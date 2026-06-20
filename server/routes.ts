import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import session from "express-session";
import MemoryStore from "memorystore";
import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import { sendWorkOrderTo1C, sendWorkActTo1C } from "./1c-sync";
import crypto from "crypto";

function hashPassword(password: string): string {
  return crypto.createHash("sha256").update(password + "nexttaxi_salt").digest("hex");
}

function checkPassword(plain: string, stored: string): boolean {
  // Support both plain text (legacy seed) and hashed
  if (stored === plain) return true;
  return hashPassword(plain) === stored;
}

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  const SessionStore = MemoryStore(session);
  app.use(
    session({
      cookie: { maxAge: 86400000 },
      store: new SessionStore({ checkPeriod: 86400000 }),
      resave: false,
      saveUninitialized: false,
      secret: process.env.SESSION_SECRET || "nexttaxi_dev_secret",
    })
  );

  app.use(passport.initialize());
  app.use(passport.session());

  passport.use(
    new LocalStrategy(async (username, password, done) => {
      const user = await storage.getUserByUsername(username);
      if (!user || !checkPassword(password, user.password)) {
        return done(null, false);
      }
      return done(null, user);
    })
  );

  passport.serializeUser((user: any, done) => done(null, user.id));
  passport.deserializeUser(async (id: number, done) => {
    const user = await storage.getUser(id);
    done(null, user);
  });

  // Auth
  app.post(api.auth.login.path, passport.authenticate("local"), (req, res) => res.json(req.user));
  app.post(api.auth.logout.path, (req, res, next) => {
    req.logout((err) => { if (err) return next(err); res.json({ message: "Logged out" }); });
  });
  app.get(api.auth.me.path, (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    res.json(req.user);
  });

  // Cars
  app.get(api.cars.list.path, async (req, res) => res.json(await storage.getCars()));
  app.post(api.cars.create.path, async (req, res) => {
    try {
      const input = api.cars.create.input.extend({ driverId: z.coerce.number().optional() }).parse(req.body);
      res.status(201).json(await storage.createCar(input as any));
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });
  app.patch("/api/cars/:id", async (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") return res.status(403).json({ message: "Forbidden" });
    try {
      res.json(await storage.updateCar(Number(req.params.id), req.body));
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });
  app.delete("/api/cars/:id", async (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") return res.status(403).json({ message: "Forbidden" });
    await storage.deleteCar(Number(req.params.id));
    res.json({ message: "Deleted" });
  });

  // Mechanics (users with role=mechanic)
  app.post("/api/mechanics", async (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") return res.status(403).json({ message: "Forbidden" });
    try {
      const { name, username, phone, password } = req.body;
      if (!name || !username || !password) return res.status(400).json({ message: "name, username, password обязательны" });
      const user = await storage.createUser({ name, username, password, role: "mechanic", phone: phone || null });
      res.status(201).json(user);
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });
  app.patch("/api/mechanics/:id", async (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") return res.status(403).json({ message: "Forbidden" });
    try {
      res.json(await storage.updateUser(Number(req.params.id), req.body));
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });
  app.delete("/api/mechanics/:id", async (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") return res.status(403).json({ message: "Forbidden" });
    await storage.deleteUser(Number(req.params.id));
    res.json({ message: "Deleted" });
  });

  // Requests
  app.get(api.requests.list.path, async (req, res) => res.json(await storage.getRequests()));
  app.post(api.requests.create.path, async (req, res) => {
    try {
      const bodySchema = api.requests.create.input.extend({ carId: z.coerce.number() });
      // Validation: description required
      const input = bodySchema.parse(req.body);
      if (!input.description || input.description.trim().length < 5) {
        return res.status(400).json({ message: "Описание должно содержать не менее 5 символов" });
      }
      res.status(201).json(await storage.createRequest(input));
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });
  app.patch(api.requests.update.path, async (req, res) => {
    try {
      const input = api.requests.update.input.parse(req.body);
      res.json(await storage.updateRequest(Number(req.params.id), input));
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });

  // Work Orders
  app.get(api.workOrders.list.path, async (req, res) => res.json(await storage.getWorkOrders()));
  app.post(api.workOrders.create.path, async (req, res) => {
    try {
      const input = api.workOrders.create.input.extend({
        requestId: z.coerce.number(),
        mechanicId: z.coerce.number().optional(),
        scheduledDate: z.coerce.date().optional(),
      }).parse(req.body);
      const item = await storage.createWorkOrder(input as any);
      await storage.updateRequest(item.requestId, { status: "accepted" });
      // Auto-send work order to 1C right after mechanic is assigned
      sendWorkOrderTo1C(item.id).catch(console.error);
      res.status(201).json(item);
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });

  function mockHandler(req: any, res: any) {
    const body = req.body;
    const delay = 100 + Math.floor(Math.random() * 300);
    setTimeout(() => {
      if (Math.random() < 0.1) {
        return res.status(500).json({ error: "Тестовая ошибка 1С: внутренняя ошибка сервера" });
      }
      const docType = body.documentType === "WorkAct" ? "ACT" : "WO";
      const docNum = body.actNumber || body.orderNumber || 0;
      const fakeId = `${docType}-${String(docNum).padStart(6, "0")}-${Date.now().toString(36).toUpperCase()}`;
      res.json({
        id: fakeId,
        Ref_Key: fakeId,
        number: fakeId,
        status: "posted",
        message: `Документ «${body.documentType === "WorkAct" ? "Акт выполненных работ" : "Наряд-заказ"}» успешно проведён`,
      });
    }, delay);
  }
  app.post("/api/mock-1c/workorder", mockHandler);
  app.post("/api/mock-1c/workact", mockHandler);
  app.post("/api/mock-1c", mockHandler);

  // 1C Sync endpoint
  app.post("/api/work-orders/:id/sync-1c", async (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") {
      return res.status(403).json({ message: "Forbidden" });
    }
    const result = await sendWorkOrderTo1C(Number(req.params.id));
    res.json(result);
  });

  app.get("/api/sync-logs", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    res.json(await storage.getSyncLogs());
  });

  const onesSettings: { url?: string; login?: string } = {
    url: process.env.ONES_API_URL,
    login: process.env.ONES_API_LOGIN,
  };
  app.get("/api/settings/1c", (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") return res.status(403).json({ message: "Forbidden" });
    res.json({ url: onesSettings.url || "", login: onesSettings.login || "", configured: !!onesSettings.url });
  });
  app.post("/api/settings/1c", (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") return res.status(403).json({ message: "Forbidden" });
    const { url, login, password } = req.body;
    if (url) { onesSettings.url = url; process.env.ONES_API_URL = url; }
    if (login) { onesSettings.login = login; process.env.ONES_API_LOGIN = login; }
    if (password) { process.env.ONES_API_PASSWORD = password; }
    res.json({ message: "Настройки сохранены", configured: !!onesSettings.url });
  });

  // Work Acts
  app.get(api.workActs.list.path, async (req, res) => res.json(await storage.getWorkActs()));
  app.post(api.workActs.create.path, async (req, res) => {
    try {
      const input = api.workActs.create.input.extend({
        workOrderId: z.coerce.number(),
        mechanicId: z.coerce.number(),
        totalTime: z.coerce.number(),
        totalAmount: z.coerce.number(),
      }).parse(req.body);
      const item = await storage.createWorkAct(input);
      await storage.updateWorkOrder(item.workOrderId, { status: "completed" });
      res.status(201).json(item);
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });
  app.patch(api.workActs.update.path, async (req, res) => {
    try {
      const input = api.workActs.update.input.parse(req.body);
      const item = await storage.updateWorkAct(Number(req.params.id), input);
      if (input.status === "approved") {
        sendWorkActTo1C(item.id).catch(console.error);
      }
      res.json(item);
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });

  app.post("/api/work-acts/:id/recompute-total", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    try {
      const act = await storage.recomputeActTotal(Number(req.params.id));
      res.json(act);
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });

  app.get(api.parts.list.path, async (req, res) => res.json(await storage.getParts()));
  app.post("/api/parts", async (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") return res.status(403).json({ message: "Forbidden" });
    try {
      const { article, name, price, quantity } = req.body;
      if (!article || !name || price == null) return res.status(400).json({ message: "article, name, price обязательны" });
      const part = await storage.createPart({ article, name, price: Math.round(Number(price) * 100), quantity: Number(quantity) || 0 });
      res.status(201).json(part);
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });
  app.patch("/api/parts/:id", async (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") return res.status(403).json({ message: "Forbidden" });
    try {
      const { article, name, price, quantity } = req.body;
      const updates: any = {};
      if (article !== undefined) updates.article = article;
      if (name !== undefined) updates.name = name;
      if (price !== undefined) updates.price = Math.round(Number(price) * 100);
      if (quantity !== undefined) updates.quantity = Number(quantity);
      const part = await storage.updatePart(Number(req.params.id), updates);
      res.json(part);
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });
  app.delete("/api/parts/:id", async (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") return res.status(403).json({ message: "Forbidden" });
    await storage.deletePart(Number(req.params.id));
    res.json({ message: "Deleted" });
  });

  app.get("/api/work-orders/:id/parts", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    res.json(await storage.getWorkOrderParts(Number(req.params.id)));
  });
  app.post("/api/work-orders/:id/parts", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    try {
      const { partId, quantity } = req.body;
      const entry = await storage.addWorkOrderPart({ workOrderId: Number(req.params.id), partId: Number(partId), quantity: Number(quantity) || 1 });
      res.status(201).json(entry);
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });
  app.delete("/api/work-order-parts/:id", async (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Unauthorized" });
    await storage.deleteWorkOrderPart(Number(req.params.id));
    res.json({ message: "Deleted" });
  });

  app.get(api.standardWorks.list.path, async (req, res) => res.json(await storage.getStandardWorks()));
  app.post("/api/standard-works", async (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") return res.status(403).json({ message: "Forbidden" });
    try {
      const { name, price, timeNorm } = req.body;
      if (!name || price == null || timeNorm == null) return res.status(400).json({ message: "name, price, timeNorm обязательны" });
      const item = await storage.createStandardWork({ name, price: Math.round(Number(price) * 100), timeNorm: Number(timeNorm) });
      res.status(201).json(item);
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });
  app.patch("/api/standard-works/:id", async (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") return res.status(403).json({ message: "Forbidden" });
    try {
      const { name, price, timeNorm } = req.body;
      const updates: any = {};
      if (name !== undefined) updates.name = name;
      if (price !== undefined) updates.price = Math.round(Number(price) * 100);
      if (timeNorm !== undefined) updates.timeNorm = Number(timeNorm);
      res.json(await storage.updateStandardWork(Number(req.params.id), updates));
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });
  app.delete("/api/standard-works/:id", async (req, res) => {
    if (!req.isAuthenticated() || (req.user as any)?.role !== "admin") return res.status(403).json({ message: "Forbidden" });
    await storage.deleteStandardWork(Number(req.params.id));
    res.json({ message: "Deleted" });
  });
  app.get(api.mechanics.list.path, async (req, res) => res.json(await storage.getMechanics()));

  async function seed() {
    const mechanics = await storage.getMechanics();
    if (mechanics.length === 0) {
      await storage.createUser({ username: "admin", password: "password", role: "admin", name: "Иванов Админ", phone: "+79001112233" });
      const m1 = await storage.createUser({ username: "mechanic", password: "password", role: "mechanic", name: "Петров Механик", phone: "+79002223344" });
      const d1 = await storage.createUser({ username: "driver", password: "password", role: "driver", name: "Сидоров Водитель", phone: "+79003334455" });
      const c1 = await storage.createCar({ licensePlate: "А123ВС77", brand: "Kia", model: "Rio", driverId: d1.id });
      const c2 = await storage.createCar({ licensePlate: "Х987УЗ99", brand: "Hyundai", model: "Solaris", driverId: d1.id });
      const req1 = await storage.createRequest({ carId: c1.id, description: "Стук в подвеске при движении", priority: "high", status: "accepted" });
      await storage.createRequest({ carId: c2.id, description: "Плановое ТО — замена масла и фильтров", priority: "medium", status: "pending" });
      const { db } = await import("./db");
      const { parts, standardWorks } = await import("@shared/schema");
      const partsArr = [
        { article: "1001", name: "Масло моторное 5W-30", price: 5000, quantity: 100 },
        { article: "1002", name: "Фильтр масляный", price: 800, quantity: 50 },
        { article: "1003", name: "Колодки тормозные", price: 1500, quantity: 40 },
        { article: "1004", name: "Свечи зажигания (к-т)", price: 1200, quantity: 30 },
      ];
      for (const p of partsArr) await db.insert(parts).values(p).onConflictDoNothing();
      const worksArr = [
        { name: "Замена масла и фильтра", price: 1000, timeNorm: 30 },
        { name: "Диагностика подвески", price: 800, timeNorm: 45 },
        { name: "Замена тормозных колодок", price: 1200, timeNorm: 60 },
        { name: "Компьютерная диагностика", price: 600, timeNorm: 20 },
      ];
      for (const w of worksArr) await db.insert(standardWorks).values(w).onConflictDoNothing();
      await storage.createWorkOrder({ requestId: req1.id, mechanicId: m1.id, status: "scheduled" });
    }
  }

  seed().catch(console.error);
  return httpServer;
}

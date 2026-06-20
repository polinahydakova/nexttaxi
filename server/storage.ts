import { db } from "./db";
import { eq } from "drizzle-orm";
import {
  users, cars, repairRequests, workOrders, workActs, parts, standardWorks, syncLogs, workOrderParts,
  type User, type Car, type RepairRequest, type WorkOrder, type WorkAct, type Part, type StandardWork, type SyncLog, type WorkOrderPart,
  type InsertUser, type InsertCar, type InsertRepairRequest, type InsertWorkOrder, type InsertWorkAct,
} from "@shared/schema";

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  getMechanics(): Promise<User[]>;

  getCars(): Promise<Car[]>;
  getCar(id: number): Promise<Car | undefined>;
  createCar(car: InsertCar): Promise<Car>;
  updateCar(id: number, updates: Partial<InsertCar>): Promise<Car>;
  deleteCar(id: number): Promise<void>;

  getRequests(): Promise<RepairRequest[]>;
  getRequest(id: number): Promise<RepairRequest | undefined>;
  createRequest(request: InsertRepairRequest): Promise<RepairRequest>;
  updateRequest(id: number, updates: Partial<InsertRepairRequest>): Promise<RepairRequest>;

  getWorkOrders(): Promise<WorkOrder[]>;
  getWorkOrder(id: number): Promise<WorkOrder | undefined>;
  createWorkOrder(order: InsertWorkOrder): Promise<WorkOrder>;
  updateWorkOrder(id: number, updates: Partial<WorkOrder>): Promise<WorkOrder>;

  getWorkActs(): Promise<WorkAct[]>;
  getWorkAct(id: number): Promise<WorkAct | undefined>;
  createWorkAct(act: InsertWorkAct): Promise<WorkAct>;
  updateWorkAct(id: number, updates: Partial<InsertWorkAct>): Promise<WorkAct>;

  getParts(): Promise<Part[]>;
  createPart(part: { article: string; name: string; price: number; quantity: number }): Promise<Part>;
  updatePart(id: number, updates: Partial<{ article: string; name: string; price: number; quantity: number }>): Promise<Part>;
  deletePart(id: number): Promise<void>;

  updateUser(id: number, updates: Partial<InsertUser>): Promise<User>;
  deleteUser(id: number): Promise<void>;

  getStandardWorks(): Promise<StandardWork[]>;
  createStandardWork(work: { name: string; price: number; timeNorm: number }): Promise<StandardWork>;
  updateStandardWork(id: number, updates: Partial<{ name: string; price: number; timeNorm: number }>): Promise<StandardWork>;
  deleteStandardWork(id: number): Promise<void>;

  getWorkOrderParts(workOrderId: number): Promise<WorkOrderPart[]>;
  addWorkOrderPart(entry: { workOrderId: number; partId: number; quantity: number }): Promise<WorkOrderPart>;
  deleteWorkOrderPart(id: number): Promise<void>;
  recomputeActTotal(actId: number): Promise<WorkAct>;

  getSyncLogs(): Promise<SyncLog[]>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async getMechanics(): Promise<User[]> {
    return await db.select().from(users).where(eq(users.role, "mechanic"));
  }

  async getCars(): Promise<Car[]> {
    return await db.select().from(cars);
  }

  async getCar(id: number): Promise<Car | undefined> {
    const [car] = await db.select().from(cars).where(eq(cars.id, id));
    return car;
  }

  async createCar(insertCar: InsertCar): Promise<Car> {
    const [car] = await db.insert(cars).values(insertCar).returning();
    return car;
  }

  async updateCar(id: number, updates: Partial<InsertCar>): Promise<Car> {
    const [car] = await db.update(cars).set(updates).where(eq(cars.id, id)).returning();
    return car;
  }

  async deleteCar(id: number): Promise<void> {
    await db.delete(cars).where(eq(cars.id, id));
  }

  async updateUser(id: number, updates: Partial<InsertUser>): Promise<User> {
    const [user] = await db.update(users).set(updates).where(eq(users.id, id)).returning();
    return user;
  }

  async deleteUser(id: number): Promise<void> {
    await db.delete(users).where(eq(users.id, id));
  }

  async getRequests(): Promise<RepairRequest[]> {
    return await db.select().from(repairRequests);
  }

  async getRequest(id: number): Promise<RepairRequest | undefined> {
    const [request] = await db.select().from(repairRequests).where(eq(repairRequests.id, id));
    return request;
  }

  async createRequest(insertRequest: InsertRepairRequest): Promise<RepairRequest> {
    const [request] = await db.insert(repairRequests).values(insertRequest).returning();
    return request;
  }

  async updateRequest(id: number, updates: Partial<InsertRepairRequest>): Promise<RepairRequest> {
    const [request] = await db.update(repairRequests).set(updates).where(eq(repairRequests.id, id)).returning();
    return request;
  }

  async getWorkOrders(): Promise<WorkOrder[]> {
    return await db.select().from(workOrders);
  }

  async getWorkOrder(id: number): Promise<WorkOrder | undefined> {
    const [order] = await db.select().from(workOrders).where(eq(workOrders.id, id));
    return order;
  }

  async createWorkOrder(insertOrder: InsertWorkOrder): Promise<WorkOrder> {
    const [order] = await db.insert(workOrders).values(insertOrder).returning();
    return order;
  }

  async updateWorkOrder(id: number, updates: Partial<WorkOrder>): Promise<WorkOrder> {
    const [order] = await db.update(workOrders).set(updates).where(eq(workOrders.id, id)).returning();
    return order;
  }

  async getWorkActs(): Promise<WorkAct[]> {
    return await db.select().from(workActs);
  }

  async getWorkAct(id: number): Promise<WorkAct | undefined> {
    const [act] = await db.select().from(workActs).where(eq(workActs.id, id));
    return act;
  }

  async createWorkAct(insertAct: InsertWorkAct): Promise<WorkAct> {
    const [act] = await db.insert(workActs).values(insertAct).returning();
    return act;
  }

  async updateWorkAct(id: number, updates: Partial<InsertWorkAct>): Promise<WorkAct> {
    const [act] = await db.update(workActs).set(updates).where(eq(workActs.id, id)).returning();
    return act;
  }

  async getParts(): Promise<Part[]> {
    return await db.select().from(parts);
  }

  async createPart(part: { article: string; name: string; price: number; quantity: number }): Promise<Part> {
    const [created] = await db.insert(parts).values(part).returning();
    return created;
  }

  async updatePart(id: number, updates: Partial<{ article: string; name: string; price: number; quantity: number }>): Promise<Part> {
    const [updated] = await db.update(parts).set(updates).where(eq(parts.id, id)).returning();
    return updated;
  }

  async deletePart(id: number): Promise<void> {
    await db.delete(parts).where(eq(parts.id, id));
  }

  async getStandardWorks(): Promise<StandardWork[]> {
    return await db.select().from(standardWorks);
  }

  async createStandardWork(work: { name: string; price: number; timeNorm: number }): Promise<StandardWork> {
    const [item] = await db.insert(standardWorks).values(work).returning();
    return item;
  }

  async updateStandardWork(id: number, updates: Partial<{ name: string; price: number; timeNorm: number }>): Promise<StandardWork> {
    const [item] = await db.update(standardWorks).set(updates).where(eq(standardWorks.id, id)).returning();
    return item;
  }

  async deleteStandardWork(id: number): Promise<void> {
    await db.delete(standardWorks).where(eq(standardWorks.id, id));
  }

  async getWorkOrderParts(workOrderId: number): Promise<WorkOrderPart[]> {
    return await db.select().from(workOrderParts).where(eq(workOrderParts.workOrderId, workOrderId));
  }

  async addWorkOrderPart(entry: { workOrderId: number; partId: number; quantity: number }): Promise<WorkOrderPart> {
    const [created] = await db.insert(workOrderParts).values(entry).returning();
    return created;
  }

  async deleteWorkOrderPart(id: number): Promise<void> {
    await db.delete(workOrderParts).where(eq(workOrderParts.id, id));
  }

  async recomputeActTotal(actId: number): Promise<WorkAct> {
    const [act] = await db.select().from(workActs).where(eq(workActs.id, actId));
    if (!act) throw new Error("Act not found");
    const woParts = await db.select().from(workOrderParts).where(eq(workOrderParts.workOrderId, act.workOrderId));
    let totalAmount = 0;
    for (const wop of woParts) {
      const [part] = await db.select().from(parts).where(eq(parts.id, wop.partId));
      if (part) totalAmount += part.price * wop.quantity;
    }
    const [updated] = await db.update(workActs).set({ totalAmount }).where(eq(workActs.id, actId)).returning();
    return updated;
  }

  async getSyncLogs(): Promise<SyncLog[]> {
    return await db.select().from(syncLogs);
  }
}

export const storage = new DatabaseStorage();

import { db } from "./db";
import { workOrders, workActs, repairRequests, cars, users, parts, workOrderParts, syncLogs } from "@shared/schema";
import { eq } from "drizzle-orm";

async function logSync(action: string, status: "success" | "error", details: string) {
  await db.insert(syncLogs).values({ action, status, details });
}

async function post1C(endpoint: string, payload: object): Promise<{ success: boolean; externalId?: string; error?: string }> {
  const apiUrl = process.env.ONES_API_URL;
  const apiLogin = process.env.ONES_API_LOGIN;
  const apiPassword = process.env.ONES_API_PASSWORD;

  if (!apiUrl) {
    return { success: false, error: "1С API не настроен. Укажите ONES_API_URL в переменных окружения." };
  }

  const url = apiUrl.replace(/\/$/, "") + endpoint;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiLogin && apiPassword) {
    headers["Authorization"] = "Basic " + Buffer.from(`${apiLogin}:${apiPassword}`).toString("base64");
  }

  let lastError = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      });

      if (response.ok) {
        let externalId = `ID-${Date.now()}`;
        try {
          const data = await response.json();
          externalId = data?.id || data?.Ref_Key || data?.number || externalId;
        } catch {}
        return { success: true, externalId };
      } else {
        lastError = `HTTP ${response.status}: ${await response.text().catch(() => "")}`;
      }
    } catch (err: any) {
      lastError = err.message || "Ошибка сети";
    }

    if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 2000));
  }

  return { success: false, error: `Все 3 попытки неудачны: ${lastError}` };
}


export async function sendWorkOrderTo1C(workOrderId: number): Promise<{ success: boolean; externalId?: string; error?: string }> {
  const [order] = await db.select().from(workOrders).where(eq(workOrders.id, workOrderId));
  if (!order) return { success: false, error: "Наряд не найден" };

  const [request] = await db.select().from(repairRequests).where(eq(repairRequests.id, order.requestId));
  const [car] = request ? await db.select().from(cars).where(eq(cars.id, request.carId)) : [undefined];
  const mechanic = order.mechanicId ? (await db.select().from(users).where(eq(users.id, order.mechanicId)))[0] : undefined;
  const driver = car?.driverId ? (await db.select().from(users).where(eq(users.id, car.driverId)))[0] : undefined;

  const payload = {
    documentType: "WorkOrder",
    orderNumber: order.id,
    scheduledDate: order.scheduledDate ?? new Date(),
    status: order.status,
    description: request?.description ?? "",
    priority: request?.priority ?? "",
    car: {
      licensePlate: car?.licensePlate ?? "",
      brand: car?.brand ?? "",
      model: car?.model ?? "",
    },
    driver: {
      name: driver?.name ?? "",
      phone: driver?.phone ?? "",
    },
    mechanic: {
      name: mechanic?.name ?? "",
      phone: mechanic?.phone ?? "",
    },
  };

  const result = await post1C("/workorder", payload);

  if (result.success) {
    await db.update(workOrders)
      .set({ syncStatus: true, externalId: result.externalId, syncedAt: new Date() })
      .where(eq(workOrders.id, workOrderId));
    await logSync(
      "export_work_order",
      "success",
      `Наряд №${workOrderId} отправлен в 1С. ID документа: ${result.externalId}`
    );
  } else {
    await logSync(
      "export_work_order",
      "error",
      `Ошибка отправки наряда №${workOrderId}: ${result.error}`
    );
  }

  return result;
}

// ─── 2. Отправка АКТА ВЫПОЛНЕННЫХ РАБОТ (при утверждении акта) ─────────────
export async function sendWorkActTo1C(actId: number): Promise<{ success: boolean; externalId?: string; error?: string }> {
  const [act] = await db.select().from(workActs).where(eq(workActs.id, actId));
  if (!act) return { success: false, error: "Акт не найден" };

  const [order] = await db.select().from(workOrders).where(eq(workOrders.id, act.workOrderId));
  const [request] = order ? await db.select().from(repairRequests).where(eq(repairRequests.id, order.requestId)) : [undefined];
  const [car] = request ? await db.select().from(cars).where(eq(cars.id, request.carId)) : [undefined];
  const mechanic = act.mechanicId ? (await db.select().from(users).where(eq(users.id, act.mechanicId)))[0] : undefined;
  const driver = car?.driverId ? (await db.select().from(users).where(eq(users.id, car.driverId)))[0] : undefined;

  const orderParts = await db.select().from(workOrderParts).where(eq(workOrderParts.workOrderId, act.workOrderId));
  const partsData = await Promise.all(
    orderParts.map(async (op) => {
      const [part] = await db.select().from(parts).where(eq(parts.id, op.partId));
      return part ? {
        article: part.article,
        name: part.name,
        quantity: op.quantity,
        pricePerUnit: part.price / 100,
        totalPrice: (part.price * op.quantity) / 100,
      } : null;
    })
  );

  const payload = {
    documentType: "WorkAct",
    actNumber: act.id,
    workOrderNumber: act.workOrderId,
    workOrderExternalId: order?.externalId ?? null,
    date: new Date().toISOString(),
    car: {
      licensePlate: car?.licensePlate ?? "",
      brand: car?.brand ?? "",
      model: car?.model ?? "",
    },
    driver: {
      name: driver?.name ?? "",
      phone: driver?.phone ?? "",
    },
    mechanic: {
      name: mechanic?.name ?? "",
      phone: mechanic?.phone ?? "",
    },
    works: [{
      description: request?.description ?? "",
      totalTimeMinutes: act.totalTime,
      totalTimeHours: +(act.totalTime / 60).toFixed(2),
    }],
    parts: partsData.filter(Boolean),
    totalAmount: act.totalAmount / 100,
    comments: act.comments ?? "",
  };

  const result = await post1C("/workact", payload);

  if (result.success) {
    await logSync(
      "export_work_act",
      "success",
      `Акт №${actId} (наряд №${act.workOrderId}) отправлен в 1С. ID документа: ${result.externalId}`
    );
    // Also mark work order as synced if not already
    if (order && !order.syncStatus) {
      await db.update(workOrders)
        .set({ syncStatus: true, syncedAt: new Date() })
        .where(eq(workOrders.id, act.workOrderId));
    }
  } else {
    await logSync(
      "export_work_act",
      "error",
      `Ошибка отправки акта №${actId}: ${result.error}`
    );
  }

  return result;
}

export async function getSyncLogs(limit = 50) {
  return await db.select().from(syncLogs).orderBy().limit(limit);
}

import { pgTable, text, serial, integer, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { relations } from "drizzle-orm";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  role: text("role").notNull(), // 'driver', 'mechanic', 'admin'
  name: text("name").notNull(),
  phone: text("phone"),
});

export const cars = pgTable("cars", {
  id: serial("id").primaryKey(),
  licensePlate: text("license_plate").notNull().unique(),
  brand: text("brand").notNull(),
  model: text("model").notNull(),
  driverId: integer("driver_id").references(() => users.id),
});

export const parts = pgTable("parts", {
  id: serial("id").primaryKey(),
  article: text("article").notNull().unique(),
  name: text("name").notNull(),
  price: integer("price").notNull(), // in cents
  quantity: integer("quantity").notNull().default(0),
});

export const standardWorks = pgTable("standard_works", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  price: integer("price").notNull(), // in cents
  timeNorm: integer("time_norm").notNull(), // in minutes
});

export const repairRequests = pgTable("repair_requests", {
  id: serial("id").primaryKey(),
  carId: integer("car_id").references(() => cars.id).notNull(),
  description: text("description").notNull(),
  priority: text("priority").notNull(), // 'low', 'medium', 'high'
  status: text("status").notNull().default('pending'), // 'pending', 'accepted', 'in_progress', 'completed', 'cancelled'
  createdAt: timestamp("created_at").defaultNow(),
});

export const workOrders = pgTable("work_orders", {
  id: serial("id").primaryKey(),
  requestId: integer("request_id").references(() => repairRequests.id).notNull(),
  mechanicId: integer("mechanic_id").references(() => users.id),
  status: text("status").notNull().default('scheduled'), // 'scheduled', 'in_progress', 'completed'
  scheduledDate: timestamp("scheduled_date"),
  // 1C sync fields
  syncStatus: boolean("sync_status").default(false),
  externalId: text("external_id"),
  syncedAt: timestamp("synced_at"),
});

export const workOrderParts = pgTable("work_order_parts", {
  id: serial("id").primaryKey(),
  workOrderId: integer("work_order_id").references(() => workOrders.id).notNull(),
  partId: integer("part_id").references(() => parts.id).notNull(),
  quantity: integer("quantity").notNull(),
});

export const workOrderWorks = pgTable("work_order_works", {
  id: serial("id").primaryKey(),
  workOrderId: integer("work_order_id").references(() => workOrders.id).notNull(),
  workId: integer("work_id").references(() => standardWorks.id).notNull(),
});

export const workActs = pgTable("work_acts", {
  id: serial("id").primaryKey(),
  workOrderId: integer("work_order_id").references(() => workOrders.id).notNull(),
  mechanicId: integer("mechanic_id").references(() => users.id).notNull(),
  totalTime: integer("total_time").notNull(), // in minutes
  totalAmount: integer("total_amount").notNull(), // in cents
  status: text("status").notNull().default('pending_review'), // 'pending_review', 'approved', 'rejected'
  comments: text("comments"),
});

export const syncLogs = pgTable("sync_logs", {
  id: serial("id").primaryKey(),
  action: text("action").notNull(),
  status: text("status").notNull(), // 'success' | 'error'
  details: text("details"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Zod schemas
export const insertUserSchema = createInsertSchema(users).omit({ id: true });
export const insertCarSchema = createInsertSchema(cars).omit({ id: true });
export const insertPartSchema = createInsertSchema(parts).omit({ id: true });
export const insertStandardWorkSchema = createInsertSchema(standardWorks).omit({ id: true });
export const insertRepairRequestSchema = createInsertSchema(repairRequests).omit({ id: true, createdAt: true });
export const insertWorkOrderSchema = createInsertSchema(workOrders).omit({ id: true, syncStatus: true, externalId: true, syncedAt: true });
export const insertWorkOrderPartSchema = createInsertSchema(workOrderParts).omit({ id: true });
export const insertWorkOrderWorkSchema = createInsertSchema(workOrderWorks).omit({ id: true });
export const insertWorkActSchema = createInsertSchema(workActs).omit({ id: true });
export const insertSyncLogSchema = createInsertSchema(syncLogs).omit({ id: true, createdAt: true });

// Type definitions
export type User = typeof users.$inferSelect;
export type Car = typeof cars.$inferSelect;
export type Part = typeof parts.$inferSelect;
export type StandardWork = typeof standardWorks.$inferSelect;
export type RepairRequest = typeof repairRequests.$inferSelect;
export type WorkOrder = typeof workOrders.$inferSelect;
export type WorkOrderPart = typeof workOrderParts.$inferSelect;
export type WorkOrderWork = typeof workOrderWorks.$inferSelect;
export type WorkAct = typeof workActs.$inferSelect;
export type SyncLog = typeof syncLogs.$inferSelect;

export type InsertUser = z.infer<typeof insertUserSchema>;
export type InsertCar = z.infer<typeof insertCarSchema>;
export type InsertRepairRequest = z.infer<typeof insertRepairRequestSchema>;
export type InsertWorkOrder = z.infer<typeof insertWorkOrderSchema>;
export type InsertWorkAct = z.infer<typeof insertWorkActSchema>;

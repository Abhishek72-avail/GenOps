import { pgTable, text, serial, timestamp, real, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const panelsTable = pgTable("panels", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => usersTable.id, { onDelete: "cascade" }).notNull(),
  tDate: text("t_date").notNull(),
  orderNo: text("order_no"),
  serialNo: text("serial_no").notNull(),
  model: text("model").notNull().default("Single Panel"),
  category: text("category").notNull().default("Ready"), // Ready, Under Readiness, Under Repair
  amps: text("amps"),
  notification: text("notification"),
  smuHrs: real("smu_hrs"),
  remarks: text("remarks"),
  deliveryStatus: text("delivery_status"),
  deliveryTo: text("delivery_to"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertPanelSchema = createInsertSchema(panelsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertPanel = z.infer<typeof insertPanelSchema>;
export type Panel = typeof panelsTable.$inferSelect;

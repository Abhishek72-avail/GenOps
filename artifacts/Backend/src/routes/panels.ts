import { Router, type IRouter } from "express";
import { eq, ne, ilike, and, gte, lte, or } from "drizzle-orm";
import { db, panelsTable, demoUsersTable } from "@workspace/db";
import {
  ListPanelsQueryParams,
  CreatePanelBody,
  GetPanelParams,
  UpdatePanelParams,
  UpdatePanelBody,
  DeletePanelParams,
} from "@workspace/api-zod";
import { logger } from "../lib/logger";

const router: IRouter = Router();

async function requireAuth(req: any, res: any): Promise<number | null> {
  const userId = (req.session as Record<string, unknown>).userId as number | undefined;
  if (!userId) {
    res.status(401).json({ error: "Not authenticated" });
    return null;
  }

  // If this is a demo user, dynamically check database status and expiration
  if ((req.session as any).isDemoUser) {
    const demoUserId = (req.session as any).demoUserId;
    const [demoUser] = await db.select().from(demoUsersTable).where(eq(demoUsersTable.id, demoUserId));
    if (!demoUser || !demoUser.isActive || (demoUser.expiresAt && new Date() > new Date(demoUser.expiresAt))) {
      req.session.destroy(() => {});
      res.status(401).json({ error: "Your demo session has expired or been deactivated" });
      return null;
    }
  }

  return userId;
}

function requireWritePermission(req: any, res: any): boolean {
  if (req.session.isDemoUser && req.session.demoPermissions !== "edit") {
    res.status(403).json({ error: "Write access denied. You only have view-only permissions." });
    return false;
  }
  return true;
}

router.get("/panels", async (req, res): Promise<void> => {
  const userId = await requireAuth(req, res);
  if (userId === null) return;

  const qp = ListPanelsQueryParams.safeParse(req.query);
  if (!qp.success) {
    res.status(400).json({ error: qp.error.message });
    return;
  }

  const { search, category, model, serialNo, orderNo, dateFrom, dateTo } = qp.data;
  const conditions = [eq(panelsTable.userId, userId)];

  if (category) conditions.push(eq(panelsTable.category, category));
  if (model) conditions.push(eq(panelsTable.model, model));
  if (serialNo) conditions.push(ilike(panelsTable.serialNo, `%${serialNo}%`));
  if (orderNo) conditions.push(ilike(panelsTable.orderNo, `%${orderNo}%`));
  if (dateFrom) conditions.push(gte(panelsTable.tDate, dateFrom));
  if (dateTo) conditions.push(lte(panelsTable.tDate, dateTo));
  if (search) {
    conditions.push(
      or(
        ilike(panelsTable.serialNo, `%${search}%`),
        ilike(panelsTable.orderNo, `%${search}%`),
        ilike(panelsTable.notification, `%${search}%`),
        ilike(panelsTable.tDate, `%${search}%`),
        ilike(panelsTable.remarks, `%${search}%`),
        ilike(panelsTable.model, `%${search}%`),
        ilike(panelsTable.category, `%${search}%`),
        ilike(panelsTable.amps, `%${search}%`)
      )!
    );
  }

  const rows = await db
    .select()
    .from(panelsTable)
    .where(and(...conditions))
    .orderBy(panelsTable.tDate, panelsTable.serialNo);

  res.json(rows.map(r => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  })));
});

router.get("/panels/stats", async (req, res): Promise<void> => {
  const userId = await requireAuth(req, res);
  if (userId === null) return;

  const all = await db.select().from(panelsTable).where(eq(panelsTable.userId, userId));
  const currentDelivery = all.filter((r) => r.deliveryStatus === "current").length;
  const previousDelivery = all.filter((r) => r.deliveryStatus === "previous").length;
  const total = all.filter((r) => r.deliveryStatus !== "current").length;

  const categoryMap: Record<string, number> = {};

  for (const r of all) {
    if (r.deliveryStatus === "current") continue;
    categoryMap[r.category] = (categoryMap[r.category] ?? 0) + 1;
  }

  const byCategory = Object.entries(categoryMap).map(([category, count]) => ({ category, count }));

  res.json({ total, byCategory, currentDelivery, previousDelivery });
});

router.post("/panels", async (req, res): Promise<void> => {
  const userId = await requireAuth(req, res);
  if (userId === null) return;
  if (!requireWritePermission(req, res)) return;

  const parsed = CreatePanelBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const trimmedSerial = parsed.data.serialNo?.trim() || "";

  // Check if a panel with the same serialNo already exists for this user (only when provided)
  if (trimmedSerial) {
    const existing = await db
      .select()
      .from(panelsTable)
      .where(
        and(
          eq(panelsTable.userId, userId),
          ilike(panelsTable.serialNo, trimmedSerial)
        )
      );
    if (existing.length > 0) {
      res.status(400).json({ error: "This serial number already exists" });
      return;
    }
  }

  const [record] = await db
    .insert(panelsTable)
    .values({
      ...parsed.data,
      serialNo: trimmedSerial || null,
      model: parsed.data.model || "Single Panel",
      userId,
    })
    .returning();

  res.status(201).json({
    ...record,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  });
});

router.get("/panels/:id", async (req, res): Promise<void> => {
  const userId = await requireAuth(req, res);
  if (userId === null) return;

  const params = GetPanelParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [record] = await db
    .select()
    .from(panelsTable)
    .where(and(eq(panelsTable.id, params.data.id), eq(panelsTable.userId, userId)));

  if (!record) {
    res.status(404).json({ error: "Panel record not found" });
    return;
  }

  res.json({
    ...record,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  });
});

router.patch("/panels/:id", async (req, res): Promise<void> => {
  const userId = await requireAuth(req, res);
  if (userId === null) return;
  if (!requireWritePermission(req, res)) return;

  const params = UpdatePanelParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdatePanelBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const trimmedSerial = parsed.data.serialNo?.trim() || "";
  if (trimmedSerial) {
    const existing = await db
      .select()
      .from(panelsTable)
      .where(
        and(
          eq(panelsTable.userId, userId),
          ilike(panelsTable.serialNo, trimmedSerial),
          ne(panelsTable.id, params.data.id)
        )
      );
    if (existing.length > 0) {
      res.status(400).json({ error: "This serial number already exists" });
      return;
    }
  }

  const updateData = {
    ...parsed.data,
    ...(parsed.data.serialNo !== undefined ? { serialNo: trimmedSerial || null } : {}),
  };

  const [record] = await db
    .update(panelsTable)
    .set(updateData)
    .where(and(eq(panelsTable.id, params.data.id), eq(panelsTable.userId, userId)))
    .returning();

  if (!record) {
    res.status(404).json({ error: "Panel record not found" });
    return;
  }

  res.json({
    ...record,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  });
});

router.delete("/panels/:id", async (req, res): Promise<void> => {
  const userId = await requireAuth(req, res);
  if (userId === null) return;
  if (!requireWritePermission(req, res)) return;

  const params = DeletePanelParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [deleted] = await db
    .delete(panelsTable)
    .where(and(eq(panelsTable.id, params.data.id), eq(panelsTable.userId, userId)))
    .returning();

  if (!deleted) {
    res.status(404).json({ error: "Panel record not found" });
    return;
  }

  res.json({ message: "Panel record deleted successfully" });
});

export default router;

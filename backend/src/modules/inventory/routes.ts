import { Router } from "express";
import type { NextFunction, Request, Response } from "express";
import { requireAuth, requirePermission, requireWarehouseScope } from "../../middleware/auth";
import { asyncHandler, forbidden, pageMeta, pagination, unauthorized } from "../../lib/http";
import {
  createAdjustmentSchema,
  createBatchSchema,
  createBinSchema,
  createCountSchema,
  createTransferSchema,
  createUnitSchema,
  createWarehouseSchema,
  rejectAdjustmentSchema,
  updateUnitSchema,
  updateUnitStatusSchema,
  updateWarehouseSchema,
} from "./schemas";
import * as inventory from "./service";

export const inventoryRouter = Router();

/** Read a declared `:name` route param (always present for the matched route). */
function param(req: Request, name: string): string {
  return req.params[name] as string;
}

const read = [requireAuth, requirePermission("inventory.read")];

/** requireWarehouseScope reads param(req, "warehouseId"); the bins routes use :id. */
function requireWarehouseScopeById(req: Request, _res: Response, next: NextFunction): void {
  if (!req.userId) throw unauthorized();
  if (req.permissions?.includes("admin.read")) return next();
  const wid = param(req, "id");
  if (wid && req.warehouseIds && req.warehouseIds.length > 0 && !req.warehouseIds.includes(wid)) {
    throw forbidden("Warehouse out of scope");
  }
  next();
}

// ---------- Units ----------
inventoryRouter.get(
  "/admin/units",
  ...read,
  requireWarehouseScope,
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const { rows, total } = await inventory.listUnits(
      {
        status: typeof req.query.status === "string" ? req.query.status : undefined,
        warehouseId: typeof req.query.warehouseId === "string" ? req.query.warehouseId : undefined,
        variantId: typeof req.query.variantId === "string" ? req.query.variantId : undefined,
      },
      limit,
      offset,
    );
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

inventoryRouter.post(
  "/admin/units",
  requireAuth,
  requirePermission("inventory.create"),
  requireWarehouseScope,
  asyncHandler(async (req, res) => {
    const input = createUnitSchema.parse(req.body);
    const row = await inventory.createUnit(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

inventoryRouter.get(
  "/admin/units/:id",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await inventory.getUnitDetail(param(req, "id")) });
  }),
);

inventoryRouter.patch(
  "/admin/units/:id",
  requireAuth,
  requirePermission("inventory.update"),
  asyncHandler(async (req, res) => {
    const input = updateUnitSchema.parse(req.body);
    const headerVersion = Number(req.header("if-match"));
    const expectedVersion = Number.isInteger(headerVersion) && headerVersion > 0 ? headerVersion : undefined;
    res.json({
      data: await inventory.updateUnit(param(req, "id"), input, req.userId ?? null, req.requestId, expectedVersion),
    });
  }),
);

inventoryRouter.post(
  "/admin/units/:id/status",
  requireAuth,
  requirePermission("inventory.update"),
  asyncHandler(async (req, res) => {
    const input = updateUnitStatusSchema.parse(req.body);
    res.json({ data: await inventory.updateUnitStatus(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

// ---------- Batches / balances / movements ----------
inventoryRouter.get(
  "/admin/batches",
  ...read,
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const { rows, total } = await inventory.listBatches(limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

inventoryRouter.post(
  "/admin/batches",
  requireAuth,
  requirePermission("inventory.create"),
  asyncHandler(async (req, res) => {
    const input = createBatchSchema.parse(req.body);
    const row = await inventory.createBatch(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

inventoryRouter.get(
  "/admin/balances",
  ...read,
  requireWarehouseScope,
  asyncHandler(async (req, res) => {
    const warehouseId = typeof req.query.warehouseId === "string" ? req.query.warehouseId : undefined;
    const batchId = typeof req.query.batchId === "string" ? req.query.batchId : undefined;
    res.json({ data: await inventory.listBalances(warehouseId, batchId) });
  }),
);

inventoryRouter.get(
  "/admin/movements",
  ...read,
  requireWarehouseScope,
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const { rows, total } = await inventory.listMovements(
      {
        unitId: typeof req.query.unitId === "string" ? req.query.unitId : undefined,
        batchId: typeof req.query.batchId === "string" ? req.query.batchId : undefined,
        warehouseId: typeof req.query.warehouseId === "string" ? req.query.warehouseId : undefined,
        reason: typeof req.query.reason === "string" ? req.query.reason : undefined,
      },
      limit,
      offset,
    );
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

// ---------- Reservations ----------
inventoryRouter.get(
  "/admin/reservations",
  ...read,
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const { limit, offset } = pagination(req);
    const { rows, total } = await inventory.listReservations(status, limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

inventoryRouter.post(
  "/admin/reservations/:id/release",
  requireAuth,
  requirePermission("inventory.update"),
  asyncHandler(async (req, res) => {
    res.json({ data: await inventory.releaseReservation(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

// ---------- Counts ----------
inventoryRouter.get(
  "/admin/counts",
  ...read,
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const { limit, offset } = pagination(req);
    const { rows, total } = await inventory.listCounts(status, limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

inventoryRouter.get(
  "/admin/counts/:id",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await inventory.getCountDetail(param(req, "id")) });
  }),
);

inventoryRouter.post(
  "/admin/counts",
  requireAuth,
  requirePermission("inventory.create"),
  requireWarehouseScope,
  asyncHandler(async (req, res) => {
    const input = createCountSchema.parse(req.body);
    const row = await inventory.createCount(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

inventoryRouter.post(
  "/admin/counts/:id/complete",
  requireAuth,
  requirePermission("inventory.update"),
  asyncHandler(async (req, res) => {
    res.json({ data: await inventory.completeCount(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

inventoryRouter.post(
  "/admin/counts/:id/approve",
  requireAuth,
  requirePermission("inventory.approve"),
  asyncHandler(async (req, res) => {
    res.json({ data: await inventory.approveCount(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

// ---------- Adjustments ----------
inventoryRouter.get(
  "/admin/adjustments",
  ...read,
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const { limit, offset } = pagination(req);
    const { rows, total } = await inventory.listAdjustments(status, limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

inventoryRouter.get(
  "/admin/adjustments/:id",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await inventory.getAdjustmentDetail(param(req, "id")) });
  }),
);

inventoryRouter.post(
  "/admin/adjustments",
  requireAuth,
  requirePermission("inventory.adjust"),
  requireWarehouseScope,
  asyncHandler(async (req, res) => {
    const input = createAdjustmentSchema.parse(req.body);
    const row = await inventory.createAdjustment(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

inventoryRouter.post(
  "/admin/adjustments/:id/approve",
  requireAuth,
  requirePermission("inventory.approve"),
  asyncHandler(async (req, res) => {
    res.json({ data: await inventory.approveAdjustment(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

inventoryRouter.post(
  "/admin/adjustments/:id/reject",
  requireAuth,
  requirePermission("inventory.approve"),
  asyncHandler(async (req, res) => {
    const input = rejectAdjustmentSchema.parse(req.body);
    res.json({
      data: await inventory.rejectAdjustment(param(req, "id"), input.reason, req.userId ?? null, req.requestId),
    });
  }),
);

// ---------- Transfers ----------
inventoryRouter.get(
  "/admin/transfers",
  ...read,
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const { limit, offset } = pagination(req);
    const { rows, total } = await inventory.listTransfers(status, limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

inventoryRouter.get(
  "/admin/transfers/:id",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await inventory.getTransferDetail(param(req, "id")) });
  }),
);

inventoryRouter.post(
  "/admin/transfers",
  requireAuth,
  requirePermission("inventory.create"),
  requireWarehouseScope,
  asyncHandler(async (req, res) => {
    const input = createTransferSchema.parse(req.body);
    const row = await inventory.createTransfer(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

inventoryRouter.post(
  "/admin/transfers/:id/dispatch",
  requireAuth,
  requirePermission("inventory.transfer"),
  asyncHandler(async (req, res) => {
    res.json({ data: await inventory.dispatchTransfer(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

inventoryRouter.post(
  "/admin/transfers/:id/receive",
  requireAuth,
  requirePermission("inventory.transfer"),
  asyncHandler(async (req, res) => {
    res.json({ data: await inventory.receiveTransfer(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

// ---------- Warehouses / bins ----------
inventoryRouter.get(
  "/admin/warehouses",
  ...read,
  asyncHandler(async (_req, res) => {
    res.json({ data: await inventory.listWarehouses() });
  }),
);

inventoryRouter.post(
  "/admin/warehouses",
  requireAuth,
  requirePermission("inventory.create"),
  asyncHandler(async (req, res) => {
    const input = createWarehouseSchema.parse(req.body);
    const row = await inventory.createWarehouse(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

inventoryRouter.get(
  "/admin/warehouses/:id",
  ...read,
  requireWarehouseScopeById,
  asyncHandler(async (req, res) => {
    res.json({ data: await inventory.getWarehouse(param(req, "id")) });
  }),
);

inventoryRouter.patch(
  "/admin/warehouses/:id",
  requireAuth,
  requirePermission("inventory.update"),
  requireWarehouseScopeById,
  asyncHandler(async (req, res) => {
    const input = updateWarehouseSchema.parse(req.body);
    res.json({ data: await inventory.updateWarehouse(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

inventoryRouter.get(
  "/admin/warehouses/:id/stock",
  ...read,
  requireWarehouseScopeById,
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const { warehouse, balances, units } = await inventory.listWarehouseStock(param(req, "id"), limit, offset);
    res.json({ data: balances.rows, meta: pageMeta(balances.total, limit, offset), warehouse, units: units.rows, unitsTotal: units.total });
  }),
);

inventoryRouter.get(
  "/admin/warehouses/:id/bins",
  ...read,
  requireWarehouseScopeById,
  asyncHandler(async (req, res) => {
    res.json({ data: await inventory.listBins(param(req, "id")) });
  }),
);

inventoryRouter.post(
  "/admin/warehouses/:id/bins",
  requireAuth,
  requirePermission("inventory.create"),
  requireWarehouseScopeById,
  asyncHandler(async (req, res) => {
    const input = createBinSchema.parse(req.body);
    const row = await inventory.createBin(param(req, "id"), input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

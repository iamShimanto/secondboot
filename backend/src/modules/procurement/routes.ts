import { Router } from "express";
import type { Request } from "express";
import { requireAuth, requirePermission, requireWarehouseScope } from "../../middleware/auth";
import { asyncHandler, pageMeta, pagination } from "../../lib/http";
import {
  approvePurchaseOrderSchema,
  createPurchaseOrderSchema,
  createSupplierPaymentSchema,
  createSupplierReturnSchema,
  createSupplierSchema,
  receivePurchaseOrderSchema,
  updatePurchaseOrderSchema,
  updateSupplierSchema,
} from "./schemas";
import * as procurement from "./service";

export const procurementRouter = Router();

/** Read a declared `:name` route param (always present for the matched route). */
function param(req: Request, name: string): string {
  return req.params[name] as string;
}

const read = [requireAuth, requirePermission("purchasing.read")];

// ---------- Suppliers ----------
procurementRouter.get(
  "/admin/suppliers",
  ...read,
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const { rows, total } = await procurement.listSuppliers(limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

procurementRouter.post(
  "/admin/suppliers",
  requireAuth,
  requirePermission("purchasing.create"),
  asyncHandler(async (req, res) => {
    const input = createSupplierSchema.parse(req.body);
    const row = await procurement.createSupplier(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

procurementRouter.get(
  "/admin/suppliers/:id",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await procurement.getSupplier(param(req, "id")) });
  }),
);

procurementRouter.patch(
  "/admin/suppliers/:id",
  requireAuth,
  requirePermission("purchasing.update"),
  asyncHandler(async (req, res) => {
    const input = updateSupplierSchema.parse(req.body);
    res.json({ data: await procurement.updateSupplier(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

// ---------- Purchase orders ----------
procurementRouter.post(
  "/admin/purchase-orders",
  requireAuth,
  requirePermission("purchasing.create"),
  asyncHandler(async (req, res) => {
    const input = createPurchaseOrderSchema.parse(req.body);
    const row = await procurement.createPurchaseOrder(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

procurementRouter.get(
  "/admin/purchase-orders",
  ...read,
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const supplierId = typeof req.query.supplierId === "string" ? req.query.supplierId : undefined;
    const { limit, offset } = pagination(req);
    const { rows, total } = await procurement.listPurchaseOrders(status, supplierId, limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

procurementRouter.get(
  "/admin/purchase-orders/:id",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await procurement.getPurchaseOrder(param(req, "id")) });
  }),
);

procurementRouter.patch(
  "/admin/purchase-orders/:id",
  requireAuth,
  requirePermission("purchasing.update"),
  asyncHandler(async (req, res) => {
    const input = updatePurchaseOrderSchema.parse(req.body);
    const headerVersion = Number(req.header("if-match"));
    const expectedVersion = Number.isInteger(headerVersion) && headerVersion > 0 ? headerVersion : undefined;
    res.json({
      data: await procurement.updatePurchaseOrder(param(req, "id"), input, req.userId ?? null, req.requestId, expectedVersion),
    });
  }),
);

procurementRouter.post(
  "/admin/purchase-orders/:id/submit",
  requireAuth,
  requirePermission("purchasing.update"),
  asyncHandler(async (req, res) => {
    res.json({ data: await procurement.submitPurchaseOrder(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

procurementRouter.post(
  "/admin/purchase-orders/:id/approve",
  requireAuth,
  requirePermission("purchasing.approve"),
  asyncHandler(async (req, res) => {
    // The detail action sends { reason, version } via its confirm modal;
    // the reason is recorded on the PurchaseApproval row. An absent body
    // still approves (direct API callers may send nothing).
    const input = approvePurchaseOrderSchema.parse(req.body ?? {});
    res.json({
      data: await procurement.approvePurchaseOrder(param(req, "id"), req.userId ?? null, req.requestId, input),
    });
  }),
);

procurementRouter.post(
  "/admin/purchase-orders/:id/cancel",
  requireAuth,
  requirePermission("purchasing.update"),
  asyncHandler(async (req, res) => {
    res.json({ data: await procurement.cancelPurchaseOrder(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

procurementRouter.post(
  "/admin/purchase-orders/:id/receive",
  requireAuth,
  requirePermission("purchasing.receive"),
  requireWarehouseScope,
  asyncHandler(async (req, res) => {
    const input = receivePurchaseOrderSchema.parse(req.body);
    const idempotencyKey = req.header("Idempotency-Key");
    const { receipt, replayed } = await procurement.receivePurchaseOrder(
      param(req, "id"),
      input,
      req.userId ?? null,
      idempotencyKey,
      req.requestId,
    );
    res.status(replayed ? 200 : 201).json({ data: receipt, meta: { replayed } });
  }),
);

// ---------- Receipts ----------
procurementRouter.get(
  "/admin/receipts",
  ...read,
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const { rows, total } = await procurement.listReceipts(limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

procurementRouter.get(
  "/admin/receipts/:id",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await procurement.getReceipt(param(req, "id")) });
  }),
);

// ---------- Supplier returns / payments ----------
procurementRouter.get(
  "/admin/supplier-returns",
  ...read,
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const { rows, total } = await procurement.listSupplierReturns(
      {
        supplierId: typeof req.query.supplierId === "string" ? req.query.supplierId : undefined,
        status: typeof req.query.status === "string" ? req.query.status : undefined,
      },
      limit,
      offset,
    );
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

procurementRouter.get(
  "/admin/supplier-returns/:id",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await procurement.getSupplierReturn(param(req, "id")) });
  }),
);

procurementRouter.get(
  "/admin/supplier-payments",
  ...read,
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const { rows, total } = await procurement.listSupplierPayments(
      {
        supplierId: typeof req.query.supplierId === "string" ? req.query.supplierId : undefined,
        poId: typeof req.query.poId === "string" ? req.query.poId : undefined,
      },
      limit,
      offset,
    );
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

procurementRouter.get(
  "/admin/supplier-payments/:id",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await procurement.getSupplierPayment(param(req, "id")) });
  }),
);

procurementRouter.post(
  "/admin/supplier-returns",
  requireAuth,
  requirePermission("purchasing.create"),
  asyncHandler(async (req, res) => {
    const input = createSupplierReturnSchema.parse(req.body);
    const row = await procurement.createSupplierReturn(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

procurementRouter.post(
  "/admin/supplier-payments",
  requireAuth,
  requirePermission("purchasing.create"),
  asyncHandler(async (req, res) => {
    const input = createSupplierPaymentSchema.parse(req.body);
    const row = await procurement.createSupplierPayment(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

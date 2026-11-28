import { Router } from "express";
import type { Request } from "express";
import { requireAuth, requirePermission } from "../../middleware/auth";
import { asyncHandler, pageMeta, pagination } from "../../lib/http";
import {
  addRepairPartSchema,
  adjustPartStockSchema,
  approveInspectionSchema,
  approveRepairSchema,
  createInspectionSchema,
  createInspectionTemplateSchema,
  createPartSchema,
  createRepairSchema,
  diagnoseRepairSchema,
  submitInspectionResultsSchema,
  updatePartSchema,
} from "./schemas";
import { parseSort } from "../../lib/admin-read";
import * as quality from "./service";

export const qualityRouter = Router();

/** Read a declared `:name` route param (always present for the matched route). */
function param(req: Request, name: string): string {
  return req.params[name] as string;
}

const read = [requireAuth, requirePermission("quality.read")];

// ---------- Inspection templates ----------
qualityRouter.get(
  "/admin/inspection-templates",
  ...read,
  asyncHandler(async (req, res) => {
    const categoryId = typeof req.query.categoryId === "string" ? req.query.categoryId : undefined;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    res.json({ data: await quality.listInspectionTemplates(categoryId, status) });
  }),
);

qualityRouter.post(
  "/admin/inspection-templates",
  requireAuth,
  requirePermission("quality.create"),
  asyncHandler(async (req, res) => {
    const input = createInspectionTemplateSchema.parse(req.body);
    const row = await quality.createInspectionTemplate(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

qualityRouter.get(
  "/admin/inspection-templates/:id",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await quality.getInspectionTemplate(param(req, "id")) });
  }),
);

// ---------- Inspections ----------
qualityRouter.post(
  "/admin/inspections",
  requireAuth,
  requirePermission("quality.create"),
  asyncHandler(async (req, res) => {
    const input = createInspectionSchema.parse(req.body);
    const row = await quality.createInspection(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

qualityRouter.get(
  "/admin/inspections",
  ...read,
  asyncHandler(async (req, res) => {
    const unitId = typeof req.query.unitId === "string" ? req.query.unitId : undefined;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const { limit, offset } = pagination(req);
    const { rows, total } = await quality.listInspections(unitId, status, limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

qualityRouter.get(
  "/admin/inspections/:id",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await quality.getInspection(param(req, "id")) });
  }),
);

qualityRouter.get(
  "/admin/inspections/:id/results",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await quality.listInspectionResults(param(req, "id")) });
  }),
);

qualityRouter.get(
  "/admin/inspections/:id/review",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await quality.getInspectionReview(param(req, "id")) });
  }),
);

qualityRouter.post(
  "/admin/inspections/:id/start",
  requireAuth,
  requirePermission("quality.update"),
  asyncHandler(async (req, res) => {
    res.json({ data: await quality.startInspection(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

qualityRouter.post(
  "/admin/inspections/:id/results",
  requireAuth,
  requirePermission("quality.update"),
  asyncHandler(async (req, res) => {
    const input = submitInspectionResultsSchema.parse(req.body);
    res.json({ data: await quality.submitInspectionResults(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

qualityRouter.post(
  "/admin/inspections/:id/approve",
  requireAuth,
  requirePermission("quality.approve"),
  asyncHandler(async (req, res) => {
    const input = approveInspectionSchema.parse(req.body);
    res.json({ data: await quality.approveInspection(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

qualityRouter.post(
  "/admin/inspections/:id/reinspect",
  requireAuth,
  requirePermission("quality.update"),
  asyncHandler(async (req, res) => {
    res.json({ data: await quality.reinspectInspection(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

// ---------- Repairs ----------
qualityRouter.get(
  "/admin/repairs",
  ...read,
  asyncHandler(async (req, res) => {
    const sort = parseSort(req, ["createdAt", "status"], "createdAt");
    const { limit, offset } = pagination(req);
    const { rows, total } = await quality.listRepairs(
      {
        status: typeof req.query.status === "string" ? req.query.status : undefined,
        unitId: typeof req.query.unitId === "string" ? req.query.unitId : undefined,
      },
      sort,
      limit,
      offset,
    );
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

qualityRouter.post(
  "/admin/repairs",
  requireAuth,
  requirePermission("quality.repair"),
  asyncHandler(async (req, res) => {
    const input = createRepairSchema.parse(req.body);
    const row = await quality.createRepair(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

qualityRouter.get(
  "/admin/repairs/:id",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await quality.getRepair(param(req, "id")) });
  }),
);

qualityRouter.post(
  "/admin/repairs/:id/diagnose",
  requireAuth,
  requirePermission("quality.repair"),
  asyncHandler(async (req, res) => {
    const input = diagnoseRepairSchema.parse(req.body);
    res.json({ data: await quality.diagnoseRepair(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

qualityRouter.post(
  "/admin/repairs/:id/approve",
  requireAuth,
  requirePermission("quality.approve"),
  asyncHandler(async (req, res) => {
    const input = approveRepairSchema.parse(req.body);
    res.json({ data: await quality.approveRepair(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

qualityRouter.post(
  "/admin/repairs/:id/start",
  requireAuth,
  requirePermission("quality.repair"),
  asyncHandler(async (req, res) => {
    res.json({ data: await quality.startRepair(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

qualityRouter.post(
  "/admin/repairs/:id/parts",
  requireAuth,
  requirePermission("quality.repair"),
  asyncHandler(async (req, res) => {
    const input = addRepairPartSchema.parse(req.body);
    res.json({ data: await quality.addRepairPart(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

qualityRouter.post(
  "/admin/repairs/:id/complete",
  requireAuth,
  requirePermission("quality.repair"),
  asyncHandler(async (req, res) => {
    res.json({ data: await quality.completeRepair(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

qualityRouter.post(
  "/admin/repairs/:id/close",
  requireAuth,
  requirePermission("quality.repair"),
  asyncHandler(async (req, res) => {
    res.json({ data: await quality.closeRepair(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

// ---------- Parts ----------
qualityRouter.get(
  "/admin/parts",
  ...read,
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const { rows, total } = await quality.listParts(limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

qualityRouter.get(
  "/admin/parts/:id",
  ...read,
  asyncHandler(async (req, res) => {
    res.json({ data: await quality.getPart(param(req, "id")) });
  }),
);

qualityRouter.post(
  "/admin/parts",
  requireAuth,
  requirePermission("quality.create"),
  asyncHandler(async (req, res) => {
    const input = createPartSchema.parse(req.body);
    const row = await quality.createPart(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

qualityRouter.patch(
  "/admin/parts/:id",
  requireAuth,
  requirePermission("quality.update"),
  asyncHandler(async (req, res) => {
    const input = updatePartSchema.parse(req.body);
    res.json({ data: await quality.updatePart(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

qualityRouter.post(
  "/admin/parts/:id/stock",
  requireAuth,
  requirePermission("quality.update"),
  asyncHandler(async (req, res) => {
    const input = adjustPartStockSchema.parse(req.body);
    res.json({ data: await quality.adjustPartStock(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

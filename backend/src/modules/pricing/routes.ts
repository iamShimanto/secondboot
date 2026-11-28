import { Router } from "express";
import { asyncHandler, pageMeta, pagination, unprocessable } from "../../lib/http";
import { requireAuth, requirePermission } from "../../middleware/auth";
import {
  activatePromotion,
  createCoupon,
  createPromotion,
  deactivateCoupon,
  deactivatePromotion,
  getCoupon,
  getPromotion,
  listCouponRedemptions,
  listCoupons,
  listPriceHistory,
  listPromotions,
  schedulePromotion,
  updateCoupon,
  updatePromotion,
} from "./service";
import {
  couponCreateSchema,
  couponPatchSchema,
  promotionCreateSchema,
  promotionPatchSchema,
  promotionScheduleSchema,
} from "./schemas";

export const pricingRouter = Router();

// ---------- Price history ----------
pricingRouter.get("/admin/prices", requireAuth, requirePermission("pricing.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const listingId = typeof req.query.listingId === "string" ? req.query.listingId : undefined;
  const { rows, total } = await listPriceHistory(listingId, limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

pricingRouter.get("/admin/price-history", requireAuth, requirePermission("pricing.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const listingId = typeof req.query.listingId === "string" ? req.query.listingId : undefined;
  if (!listingId) throw unprocessable("listingId query parameter is required");
  const { rows, total } = await listPriceHistory(listingId, limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

// ---------- Promotions ----------
pricingRouter.get("/admin/promotions", requireAuth, requirePermission("pricing.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const { rows, total } = await listPromotions(status, limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

pricingRouter.post("/admin/promotions", requireAuth, requirePermission("pricing.create"), asyncHandler(async (req, res) => {
  const body = promotionCreateSchema.parse(req.body);
  res.status(201).json({ data: await createPromotion(body, req.userId as string, req.requestId) });
}));

pricingRouter.get("/admin/promotions/:id", requireAuth, requirePermission("pricing.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getPromotion(req.params.id as string) });
}));

pricingRouter.patch("/admin/promotions/:id", requireAuth, requirePermission("pricing.update"), asyncHandler(async (req, res) => {
  const body = promotionPatchSchema.parse(req.body);
  res.json({ data: await updatePromotion(req.params.id as string, body, req.userId as string, req.requestId) });
}));

pricingRouter.post("/admin/promotions/:id/activate", requireAuth, requirePermission("pricing.update"), asyncHandler(async (req, res) => {
  res.json({ data: await activatePromotion(req.params.id as string, req.userId as string, req.requestId) });
}));

pricingRouter.post("/admin/promotions/:id/deactivate", requireAuth, requirePermission("pricing.update"), asyncHandler(async (req, res) => {
  res.json({ data: await deactivatePromotion(req.params.id as string, req.userId as string, req.requestId) });
}));

pricingRouter.post("/admin/promotions/:id/schedule", requireAuth, requirePermission("pricing.update"), asyncHandler(async (req, res) => {
  const body = promotionScheduleSchema.parse(req.body);
  res.json({ data: await schedulePromotion(req.params.id as string, body, req.userId as string, req.requestId) });
}));

// ---------- Coupons ----------
pricingRouter.get("/admin/coupons", requireAuth, requirePermission("pricing.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const { rows, total } = await listCoupons(status, limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

pricingRouter.post("/admin/coupons", requireAuth, requirePermission("pricing.create"), asyncHandler(async (req, res) => {
  const body = couponCreateSchema.parse(req.body);
  res.status(201).json({ data: await createCoupon(body, req.userId as string, req.requestId) });
}));

pricingRouter.get("/admin/coupons/:id", requireAuth, requirePermission("pricing.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getCoupon(req.params.id as string) });
}));

pricingRouter.patch("/admin/coupons/:id", requireAuth, requirePermission("pricing.update"), asyncHandler(async (req, res) => {
  const body = couponPatchSchema.parse(req.body);
  res.json({ data: await updateCoupon(req.params.id as string, body, req.userId as string, req.requestId) });
}));

pricingRouter.post("/admin/coupons/:id/deactivate", requireAuth, requirePermission("pricing.update"), asyncHandler(async (req, res) => {
  res.json({ data: await deactivateCoupon(req.params.id as string, req.userId as string, req.requestId) });
}));

pricingRouter.get("/admin/coupons/:id/redemptions", requireAuth, requirePermission("pricing.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listCouponRedemptions(req.params.id as string, limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

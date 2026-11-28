import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { conflict, notFound, unprocessable } from "../../lib/http";
import { auditLog } from "../../lib/audit";
import type { CouponCreateInput, CouponPatchInput, PromotionCreateInput, PromotionPatchInput, PromotionScheduleInput } from "./schemas";

function assertDiscountValue(discountType: string, discountValue: bigint): void {
  if (discountType === "PERCENT" && (discountValue < 1n || discountValue > 100n)) {
    throw unprocessable("discountValue for PERCENT must be 1..100");
  }
  if (discountType === "FIXED" && discountValue < 0n) {
    throw unprocessable("discountValue for FIXED must be >= 0 paisa");
  }
}

function assertWindow(startsAt: Date | null | undefined, endsAt: Date | null | undefined): void {
  if (startsAt && endsAt && startsAt >= endsAt) {
    throw unprocessable("startsAt must be before endsAt");
  }
}

// ---------- Price history (read-only view; prices change through catalog) ----------

export async function listPriceHistory(listingId: string | undefined, limit: number, offset: number) {
  const where = listingId ? { listingId } : {};
  const [rows, total] = await Promise.all([
    prisma.priceHistory.findMany({
      where,
      include: { listing: { select: { id: true, slug: true, title: true } } },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
    prisma.priceHistory.count({ where }),
  ]);
  return { rows, total };
}

// ---------- Promotions ----------

export async function listPromotions(status: string | undefined, limit: number, offset: number) {
  const where = status ? { status: status as "DRAFT" | "SCHEDULED" | "ACTIVE" | "EXPIRED" | "ARCHIVED" } : {};
  const [rows, total] = await Promise.all([
    prisma.promotion.findMany({ where, include: { _count: { select: { coupons: true } } }, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.promotion.count({ where }),
  ]);
  return { rows, total };
}

export async function getPromotion(id: string) {
  const promotion = await prisma.promotion.findUnique({
    where: { id },
    include: { rules: true, coupons: { select: { id: true, code: true, status: true, usedCount: true } } },
  });
  if (!promotion) throw notFound("Promotion not found");
  return promotion;
}

export async function createPromotion(input: PromotionCreateInput, actorId: string, requestId: string) {
  assertDiscountValue(input.discountType, input.discountValue);
  const startsAt = input.startsAt ? new Date(input.startsAt) : null;
  const endsAt = input.endsAt ? new Date(input.endsAt) : null;
  assertWindow(startsAt, endsAt);
  if (input.code) {
    const existing = await prisma.promotion.findUnique({ where: { code: input.code } });
    if (existing) throw conflict(`Promotion code ${input.code} already exists`);
  }
  const created = await prisma.promotion.create({
    data: {
      code: input.code ?? null,
      title: input.title,
      description: input.description ?? null,
      status: "DRAFT",
      discountType: input.discountType,
      discountValue: input.discountValue,
      minSpendMinor: input.minSpendMinor ?? 0n,
      maxDiscountMinor: input.maxDiscountMinor ?? null,
      startsAt,
      endsAt,
      usageLimit: input.usageLimit ?? null,
    },
  });
  await auditLog({ actorId, action: "promotion.create", entityType: "Promotion", entityId: created.id, diff: { code: created.code ?? "", title: created.title }, requestId });
  return created;
}

export async function updatePromotion(id: string, input: PromotionPatchInput, actorId: string, requestId: string) {
  const promotion = await prisma.promotion.findUnique({ where: { id } });
  if (!promotion) throw notFound("Promotion not found");
  // A partial patch can combine a new type with the stored value (or vice versa);
  // validate the effective pair, not just the fields present in the patch.
  assertDiscountValue(input.discountType ?? promotion.discountType, input.discountValue ?? promotion.discountValue);
  const startsAt = input.startsAt === undefined ? promotion.startsAt : input.startsAt ? new Date(input.startsAt) : null;
  const endsAt = input.endsAt === undefined ? promotion.endsAt : input.endsAt ? new Date(input.endsAt) : null;
  assertWindow(startsAt, endsAt);
  if (input.code) {
    const clash = await prisma.promotion.findUnique({ where: { code: input.code } });
    if (clash && clash.id !== id) throw conflict(`Promotion code ${input.code} already exists`);
  }
  const updated = await prisma.promotion.update({
    where: { id },
    data: {
      ...(input.code !== undefined ? { code: input.code } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.discountType !== undefined ? { discountType: input.discountType } : {}),
      ...(input.discountValue !== undefined ? { discountValue: input.discountValue } : {}),
      ...(input.minSpendMinor !== undefined ? { minSpendMinor: input.minSpendMinor } : {}),
      ...(input.maxDiscountMinor !== undefined ? { maxDiscountMinor: input.maxDiscountMinor } : {}),
      ...(input.startsAt !== undefined ? { startsAt } : {}),
      ...(input.endsAt !== undefined ? { endsAt } : {}),
      ...(input.usageLimit !== undefined ? { usageLimit: input.usageLimit } : {}),
    },
  });
  await auditLog({ actorId, action: "promotion.update", entityType: "Promotion", entityId: id, diff: { title: updated.title }, requestId });
  return updated;
}

export async function activatePromotion(id: string, actorId: string, requestId: string) {
  const promotion = await prisma.promotion.findUnique({ where: { id } });
  if (!promotion) throw notFound("Promotion not found");
  if (promotion.status === "ACTIVE") throw conflict("Promotion is already active");
  if (promotion.status !== "DRAFT" && promotion.status !== "SCHEDULED") {
    throw conflict(`Only a DRAFT or SCHEDULED promotion can be activated (current: ${promotion.status})`);
  }
  if (promotion.endsAt && promotion.endsAt < new Date()) throw unprocessable("Promotion has already ended");
  const updated = await prisma.promotion.update({ where: { id }, data: { status: "ACTIVE" } });
  await auditLog({ actorId, action: "promotion.activate", entityType: "Promotion", entityId: id, diff: { status: "ACTIVE" }, requestId });
  return updated;
}

export async function deactivatePromotion(id: string, actorId: string, requestId: string) {
  const promotion = await prisma.promotion.findUnique({ where: { id } });
  if (!promotion) throw notFound("Promotion not found");
  if (promotion.status === "ARCHIVED" || promotion.status === "EXPIRED") {
    throw conflict(`Promotion is already ${promotion.status}`);
  }
  const updated = await prisma.promotion.update({ where: { id }, data: { status: "ARCHIVED" } });
  await auditLog({ actorId, action: "promotion.deactivate", entityType: "Promotion", entityId: id, diff: { status: "ARCHIVED" }, requestId });
  return updated;
}

export async function schedulePromotion(id: string, input: PromotionScheduleInput, actorId: string, requestId: string) {
  const promotion = await prisma.promotion.findUnique({ where: { id } });
  if (!promotion) throw notFound("Promotion not found");
  if (promotion.status !== "DRAFT") throw conflict(`Only a DRAFT promotion can be scheduled (current: ${promotion.status})`);
  const startsAt = input.startsAt ? new Date(input.startsAt) : promotion.startsAt;
  const endsAt = input.endsAt ? new Date(input.endsAt) : promotion.endsAt;
  if (!startsAt) throw unprocessable("Scheduling a promotion requires startsAt");
  assertWindow(startsAt, endsAt);
  const updated = await prisma.promotion.update({ where: { id }, data: { status: "SCHEDULED", startsAt, endsAt } });
  await auditLog({ actorId, action: "promotion.schedule", entityType: "Promotion", entityId: id, diff: { status: "SCHEDULED", startsAt: startsAt.toISOString() }, requestId });
  return updated;
}

// ---------- Coupons ----------

export async function listCoupons(status: string | undefined, limit: number, offset: number) {
  const where = status ? { status: status as "ACTIVE" | "INACTIVE" | "EXPIRED" } : {};
  const [rows, total] = await Promise.all([
    prisma.coupon.findMany({ where, include: { promotion: { select: { id: true, code: true, title: true } } }, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.coupon.count({ where }),
  ]);
  return { rows, total };
}

export async function getCoupon(id: string) {
  const coupon = await prisma.coupon.findUnique({
    where: { id },
    include: { promotion: { select: { id: true, code: true, title: true, status: true } } },
  });
  if (!coupon) throw notFound("Coupon not found");
  return coupon;
}

export async function createCoupon(input: CouponCreateInput, actorId: string, requestId: string) {
  assertDiscountValue(input.discountType, input.discountValue);
  const startsAt = input.startsAt ? new Date(input.startsAt) : null;
  const endsAt = input.endsAt ? new Date(input.endsAt) : null;
  assertWindow(startsAt, endsAt);
  const existing = await prisma.coupon.findUnique({ where: { code: input.code } });
  if (existing) throw conflict(`Coupon code ${input.code} already exists`);
  if (input.promotionId) {
    const promotion = await prisma.promotion.findUnique({ where: { id: input.promotionId }, select: { id: true } });
    if (!promotion) throw notFound("Promotion not found");
  }
  const created = await prisma.coupon.create({
    data: {
      code: input.code,
      promotionId: input.promotionId ?? null,
      status: "ACTIVE",
      discountType: input.discountType,
      discountValue: input.discountValue,
      minSpendMinor: input.minSpendMinor ?? 0n,
      maxDiscountMinor: input.maxDiscountMinor ?? null,
      usageLimit: input.usageLimit ?? null,
      perCustomerLimit: input.perCustomerLimit ?? null,
      startsAt,
      endsAt,
    },
  });
  await auditLog({ actorId, action: "coupon.create", entityType: "Coupon", entityId: created.id, diff: { code: created.code }, requestId });
  return created;
}

export async function updateCoupon(id: string, input: CouponPatchInput, actorId: string, requestId: string) {
  const coupon = await prisma.coupon.findUnique({ where: { id } });
  if (!coupon) throw notFound("Coupon not found");
  assertDiscountValue(input.discountType ?? coupon.discountType, input.discountValue ?? coupon.discountValue);
  const startsAt = input.startsAt === undefined ? coupon.startsAt : input.startsAt ? new Date(input.startsAt) : null;
  const endsAt = input.endsAt === undefined ? coupon.endsAt : input.endsAt ? new Date(input.endsAt) : null;
  assertWindow(startsAt, endsAt);
  const updated = await prisma.coupon.update({
    where: { id },
    data: {
      ...(input.discountType !== undefined ? { discountType: input.discountType } : {}),
      ...(input.discountValue !== undefined ? { discountValue: input.discountValue } : {}),
      ...(input.minSpendMinor !== undefined ? { minSpendMinor: input.minSpendMinor } : {}),
      ...(input.maxDiscountMinor !== undefined ? { maxDiscountMinor: input.maxDiscountMinor } : {}),
      ...(input.startsAt !== undefined ? { startsAt } : {}),
      ...(input.endsAt !== undefined ? { endsAt } : {}),
      ...(input.usageLimit !== undefined ? { usageLimit: input.usageLimit } : {}),
      ...(input.perCustomerLimit !== undefined ? { perCustomerLimit: input.perCustomerLimit } : {}),
    },
  });
  await auditLog({ actorId, action: "coupon.update", entityType: "Coupon", entityId: id, diff: { code: updated.code }, requestId });
  return updated;
}

export async function deactivateCoupon(id: string, actorId: string, requestId: string) {
  const coupon = await prisma.coupon.findUnique({ where: { id } });
  if (!coupon) throw notFound("Coupon not found");
  if (coupon.status !== "ACTIVE") throw conflict(`Coupon is already ${coupon.status}`);
  const updated = await prisma.coupon.update({ where: { id }, data: { status: "INACTIVE" } });
  await auditLog({ actorId, action: "coupon.deactivate", entityType: "Coupon", entityId: id, diff: { status: "INACTIVE" }, requestId });
  return updated;
}

export async function listCouponRedemptions(couponId: string, limit: number, offset: number) {
  const coupon = await prisma.coupon.findUnique({ where: { id: couponId }, select: { id: true } });
  if (!coupon) throw notFound("Coupon not found");
  const [rows, total] = await Promise.all([
    prisma.couponRedemption.findMany({ where: { couponId }, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.couponRedemption.count({ where: { couponId } }),
  ]);
  return { rows, total };
}

// ---------- Atomic redemption (for checkout reuse) ----------

/**
 * Redeem a coupon inside the caller's transaction. The usedCount increment is
 * a single conditional UPDATE, so concurrent redemptions can never push the
 * count past usageLimit: the row is only incremented while the coupon is
 * ACTIVE, inside its validity window, the order meets minSpend, and
 * (usageLimit IS NULL OR usedCount < usageLimit). The per-customer cap
 * (perCustomerLimit, NULL = no cap) is checked against that customer's prior
 * redemptions first; guests (userId null) cannot be keyed per-customer, so
 * the cap does not apply to them. Returns the redemption row. Throws 409
 * when the coupon cannot be redeemed (inactive/expired/exhausted/below min
 * spend, per-customer cap reached, or already redeemed for this order).
 * `amountMinor` is the order subtotal (for the min-spend check);
 * `discountMinor` is what the redemption row records (defaults to amountMinor).
 */
export async function redeemCouponAtomic(
  tx: Prisma.TransactionClient,
  couponId: string,
  orderId: string,
  userId: string | null,
  amountMinor: bigint,
  discountMinor?: bigint,
) {
  const now = new Date();
  const coupon = await tx.coupon.findUnique({ where: { id: couponId }, select: { perCustomerLimit: true } });
  if (!coupon) throw conflict("Coupon cannot be redeemed (coupon not found)");
  if (userId && coupon.perCustomerLimit !== null && coupon.perCustomerLimit !== undefined) {
    const prior = await tx.couponRedemption.count({ where: { couponId, userId } });
    if (prior >= coupon.perCustomerLimit) {
      throw conflict("Coupon per-customer redemption limit reached");
    }
  }
  const updated = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
    UPDATE "Coupon"
    SET "usedCount" = "usedCount" + 1, "updatedAt" = ${now}
    WHERE "id" = ${couponId}::uuid
      AND "status" = 'ACTIVE'
      AND ("startsAt" IS NULL OR "startsAt" <= ${now})
      AND ("endsAt" IS NULL OR "endsAt" >= ${now})
      AND "minSpendMinor" <= ${amountMinor}
      AND ("usageLimit" IS NULL OR "usedCount" < "usageLimit")
    RETURNING "id"
  `);
  if (updated.length === 0) {
    throw conflict("Coupon cannot be redeemed (inactive, expired, exhausted, or order below minimum spend)");
  }
  try {
    return await tx.couponRedemption.create({
      data: { couponId, orderId, userId, amountMinor: discountMinor ?? amountMinor },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      // The conditional increment above already ran in this tx; rolling the
      // whole tx back (caller's job) undoes it. Surface a clear conflict.
      throw conflict("Coupon has already been redeemed for this order");
    }
    throw err;
  }
}

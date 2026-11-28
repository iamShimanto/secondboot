import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { env } from "../../config/env";
import {
  badRequest,
  conflict,
  notFound,
  randomToken,
  sha256,
  unprocessable,
} from "../../lib/http";
import { allocateDiscount, mulQty, percentOf } from "../../lib/money";
import { getGuestToken } from "../cart/service";
import { redeemCouponAtomic } from "../pricing/service";
import type { AddressInput, CreateOrderInput, QuoteInput } from "./schemas";

export type Tx = Prisma.TransactionClient;

/** Deep-convert BigInt -> decimal string so a value is safe for Prisma Json columns. */
export function toJsonSafe(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((v) => toJsonSafe(v));
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = toJsonSafe(v);
    return out;
  }
  return value;
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return toJsonSafe(value) as Prisma.InputJsonValue;
}

/** Read an AppSetting value; settings are stored as JSON (number, string or {value}). */
export async function getSetting(client: Tx | typeof prisma, key: string): Promise<unknown> {
  const row = await client.appSetting.findUnique({ where: { key } });
  return row?.value ?? null;
}

export function settingNumber(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value))) return Number(value);
  if (value !== null && typeof value === "object") {
    const v = (value as Record<string, unknown>).value;
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && !Number.isNaN(Number(v))) return Number(v);
  }
  return fallback;
}

export async function getSettingNumber(
  client: Tx | typeof prisma,
  key: string,
  fallback: number,
): Promise<number> {
  return settingNumber(await getSetting(client, key), fallback);
}

/** Serialized order shape shared by checkout + orders modules. */
export const orderInclude = {
  items: {
    orderBy: { createdAt: "asc" as const },
    include: {
      listing: { select: { id: true, slug: true, title: true } },
      allocations: true,
    },
  },
  payments: { include: { attempts: { orderBy: { createdAt: "desc" as const } } } },
  shipments: true,
  statusHistory: { orderBy: { createdAt: "asc" as const } },
  invoices: true,
} as const;

export type OrderWithRelations = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export function serializeOrder(order: OrderWithRelations) {
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    currency: order.currency,
    subtotalMinor: order.subtotalMinor,
    discountMinor: order.discountMinor,
    shippingMinor: order.shippingMinor,
    taxMinor: order.taxMinor,
    totalMinor: order.totalMinor,
    addressSnapshot: order.addressSnapshot,
    contactSnapshot: order.contactSnapshot,
    termsVersion: order.termsVersion,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    items: order.items.map((item) => ({
      id: item.id,
      listingId: item.listingId,
      listingTitle: item.listing.title,
      listingSlug: item.listing.slug,
      unitId: item.unitId,
      variantId: item.variantId,
      quantity: item.quantity,
      unitPriceMinor: item.unitPriceMinor,
      discountMinor: item.discountMinor,
      taxMinor: item.taxMinor,
      lineTotalMinor: item.lineTotalMinor,
      costSnapshotMinor: item.costSnapshotMinor,
      productSnapshot: item.productSnapshot,
      warrantySnapshot: item.warrantySnapshot,
      allocations: item.allocations.map((a) => ({
        id: a.id,
        unitId: a.unitId,
        balanceId: a.balanceId,
        quantity: a.quantity,
      })),
    })),
    payments: order.payments.map((p) => ({
      id: p.id,
      method: p.method,
      status: p.status,
      amountMinor: p.amountMinor,
      currency: p.currency,
      attempts: p.attempts.map((a) => ({
        id: a.id,
        provider: a.provider,
        merchantRef: a.merchantRef,
        providerRef: a.providerRef,
        status: a.status,
        redirectUrl: a.redirectUrl,
      })),
    })),
    shipments: order.shipments.map((s) => ({
      id: s.id,
      status: s.status,
      provider: s.provider,
      trackingRef: s.trackingRef,
      dispatchedAt: s.dispatchedAt,
      deliveredAt: s.deliveredAt,
    })),
    statusHistory: order.statusHistory.map((h) => ({
      id: h.id,
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      actorId: h.actorId,
      note: h.note,
      createdAt: h.createdAt,
    })),
    invoices: order.invoices.map((i) => ({
      id: i.id,
      number: i.number,
      status: i.status,
      totalMinor: i.totalMinor,
    })),
  };
}

// ---------- Quote computation (shared by quote + order creation) ----------

export interface QuoteLine {
  listingId: string;
  variantId: string;
  trackingMode: string;
  quantity: number;
  unitPriceMinor: bigint;
  lineTotalMinor: bigint;
}

export interface ComputedQuote {
  lines: QuoteLine[];
  subtotalMinor: bigint;
  discountMinor: bigint;
  shippingMinor: bigint;
  taxMinor: bigint;
  totalMinor: bigint;
  couponId: string | null;
  couponCode: string | null;
}

export async function computeQuote(
  client: Tx | typeof prisma,
  cartId: string,
  address: AddressInput,
  couponCode?: string,
): Promise<ComputedQuote> {
  const cart = await client.cart.findUnique({
    where: { id: cartId },
    include: {
      items: {
        orderBy: { listingId: "asc" },
        include: { listing: { include: { variant: true } } },
      },
    },
  });
  if (!cart || cart.status !== "ACTIVE") throw notFound("Cart not found");
  if (cart.items.length === 0) throw unprocessable("Cart is empty");

  const lines: QuoteLine[] = cart.items.map((item) => ({
    listingId: item.listingId,
    variantId: item.listing.variantId,
    trackingMode: item.listing.variant.trackingMode,
    quantity: item.quantity,
    unitPriceMinor: item.listing.priceMinor,
    lineTotalMinor: mulQty(item.listing.priceMinor, item.quantity),
  }));
  const subtotalMinor = lines.reduce((sum, l) => sum + l.lineTotalMinor, 0n);

  // Coupon: ACTIVE + date window + min spend. Redemption is enforced atomically at order time.
  let discountMinor = 0n;
  let couponId: string | null = null;
  if (couponCode) {
    const now = new Date();
    const coupon = await client.coupon.findUnique({ where: { code: couponCode } });
    if (!coupon || coupon.status !== "ACTIVE") throw unprocessable("Coupon is not active");
    if (coupon.startsAt && coupon.startsAt > now) throw unprocessable("Coupon is not yet valid");
    if (coupon.endsAt && coupon.endsAt < now) throw unprocessable("Coupon has expired");
    if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
      throw unprocessable("Coupon usage limit reached");
    }
    if (subtotalMinor < coupon.minSpendMinor) {
      throw unprocessable("Coupon minimum spend not met");
    }
    if (coupon.discountType === "PERCENT") {
      discountMinor = percentOf(subtotalMinor, Number(coupon.discountValue));
    } else {
      discountMinor = coupon.discountValue;
    }
    if (coupon.maxDiscountMinor !== null && discountMinor > coupon.maxDiscountMinor) {
      discountMinor = coupon.maxDiscountMinor;
    }
    if (discountMinor > subtotalMinor) discountMinor = subtotalMinor;
    couponId = coupon.id;
  }

  // Shipping: zone whose divisions JSON contains the address division, else flat fallback.
  let shippingMinor = 0n;
  const zones = await client.shippingZone.findMany({
    include: { rates: { where: { active: true }, orderBy: { priceMinor: "asc" } } },
  });
  const zone = zones.find((z) => {
    const divisions = z.divisions;
    return Array.isArray(divisions) && (divisions as unknown[]).includes(address.division);
  });
  const rate = zone?.rates.find(
    (r) => subtotalMinor >= r.minOrderMinor && (r.freeAboveMinor === null || subtotalMinor < r.freeAboveMinor),
  );
  const freeRate = zone?.rates.find(
    (r) => r.freeAboveMinor !== null && subtotalMinor >= r.freeAboveMinor,
  );
  if (freeRate) {
    shippingMinor = 0n;
  } else if (rate) {
    shippingMinor = rate.priceMinor;
  } else {
    shippingMinor = BigInt(await getSettingNumber(client, "shipping_flat_paisa", 6000));
  }

  // Tax: AppSetting tax_rate_percent, default 0 (ADR-008 — no invented rate).
  const taxRate = await getSettingNumber(client, "tax_rate_percent", 0);
  const taxable = subtotalMinor - discountMinor;
  const taxMinor = taxRate > 0 ? percentOf(taxable > 0n ? taxable : 0n, taxRate) : 0n;

  return {
    lines,
    subtotalMinor,
    discountMinor,
    shippingMinor,
    taxMinor,
    totalMinor: subtotalMinor - discountMinor + shippingMinor + taxMinor,
    couponId,
    couponCode: couponId ? (couponCode ?? null) : null,
  };
}

export async function createQuote(
  client: Tx | typeof prisma,
  input: QuoteInput,
): Promise<{ quote: Awaited<ReturnType<typeof prisma.checkoutQuote.create>>; computed: ComputedQuote }> {
  const computed = await computeQuote(client, input.cartId, input.address, input.couponCode);
  const quote = await client.checkoutQuote.create({
    data: {
      cartId: input.cartId,
      subtotalMinor: computed.subtotalMinor,
      discountMinor: computed.discountMinor,
      shippingMinor: computed.shippingMinor,
      taxMinor: computed.taxMinor,
      totalMinor: computed.totalMinor,
      couponCode: computed.couponCode,
      addressSnapshot: asJson(input.address),
      shippingOptionId: input.shippingOptionId ?? null,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      version: 1,
    },
  });
  return { quote, computed };
}

export function serializeQuote(
  quote: Awaited<ReturnType<typeof prisma.checkoutQuote.create>>,
  computed: ComputedQuote,
) {
  return {
    id: quote.id,
    cartId: quote.cartId,
    subtotalMinor: computed.subtotalMinor,
    discountMinor: computed.discountMinor,
    shippingMinor: computed.shippingMinor,
    taxMinor: computed.taxMinor,
    totalMinor: computed.totalMinor,
    currency: quote.currency,
    couponCode: quote.couponCode,
    shippingOptionId: quote.shippingOptionId,
    expiresAt: quote.expiresAt,
    version: quote.version,
    lines: computed.lines.map((l) => ({
      listingId: l.listingId,
      variantId: l.variantId,
      trackingMode: l.trackingMode,
      quantity: l.quantity,
      unitPriceMinor: l.unitPriceMinor,
      lineTotalMinor: l.lineTotalMinor,
    })),
  };
}

// ---------- Payment adapter (lazy; local fallback) ----------

export interface PaymentAdapter {
  createAttempt(input: {
    paymentId: string;
    orderId: string;
    orderNumber: string;
    amountMinor: bigint;
    currency: string;
    method: string;
    merchantRef: string;
  }): Promise<{ provider: string; redirectUrl: string; providerRef?: string }>;
}

async function loadPaymentAdapter(): Promise<PaymentAdapter | null> {
  try {
    // Dynamic spec string: the integration may not exist yet, so this must
    // not be a static import (it would fail typecheck/build until it lands).
    const spec = "../../integrations/payments/index.js";
    const mod = (await import(spec)) as unknown as {
      default?: PaymentAdapter;
      adapter?: PaymentAdapter;
      createPaymentAdapter?: (envValue: string) => PaymentAdapter;
    };
    if (mod.createPaymentAdapter) return mod.createPaymentAdapter(env.PAYMENT_ADAPTER);
    if (mod.adapter) return mod.adapter;
    if (mod.default) return mod.default;
    return null;
  } catch {
    return null;
  }
}

/**
 * Create a PaymentAttempt for a payment. Uses the configured payment adapter
 * when it exists; otherwise a local adapter (no external call) whose
 * redirect lands on the local checkout page.
 */
export async function createPaymentAttempt(input: {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  amountMinor: bigint;
  currency: string;
  method: string;
}): Promise<{ attemptId: string; merchantRef: string; provider: string; redirectUrl: string }> {
  const merchantRef = `ATT-${randomToken(12)}`;
  const adapter = await loadPaymentAdapter();
  let provider = "local";
  let redirectUrl = `${env.APP_URL}/checkout/payment/local?ref=${merchantRef}`;
  let providerRef: string | undefined;
  if (adapter) {
    try {
      const created = await adapter.createAttempt({ ...input, merchantRef });
      provider = created.provider;
      redirectUrl = created.redirectUrl;
      providerRef = created.providerRef;
    } catch {
      // Adapter failure must not lose the order: fall back to the local attempt.
      provider = "local";
      redirectUrl = `${env.APP_URL}/checkout/payment/local?ref=${merchantRef}`;
      providerRef = undefined;
    }
  } else if (env.PAYMENT_ADAPTER === "sslcommerz") {
    provider = "sslcommerz";
    redirectUrl = `${env.APP_URL}/checkout/payment/sslcommerz?ref=${merchantRef}`;
  }
  const attempt = await prisma.paymentAttempt.create({
    data: {
      paymentId: input.paymentId,
      provider,
      merchantRef,
      providerRef: providerRef ?? null,
      status: "INITIATED",
      redirectUrl,
    },
  });
  return { attemptId: attempt.id, merchantRef, provider, redirectUrl };
}

// ---------- Atomic checkout ----------

class QuoteInvalidError extends Error {
  cartId: string;
  address: AddressInput;
  couponCode: string | undefined;
  constructor(cartId: string, address: AddressInput, couponCode: string | undefined) {
    super("Quote expired or already used");
    this.cartId = cartId;
    this.address = address;
    this.couponCode = couponCode;
  }
}

function isRetryableTxError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return code === "P4001" || code === "P2034";
}

async function getOrCreateLedgerAccount(
  tx: Tx,
  code: string,
  name: string,
  type: string,
) {
  const existing = await tx.ledgerAccount.findUnique({ where: { code } });
  if (existing) return existing;
  return tx.ledgerAccount.create({ data: { code, name, type } });
}

export async function createOrderAtomic(req: Request, input: CreateOrderInput) {
  const idempotencyKey = req.header("Idempotency-Key");
  if (!idempotencyKey) throw badRequest("Idempotency-Key header is required");

  const guestToken = getGuestToken(req);
  const actorScope = req.userId ?? (guestToken ? `guest:${sha256(guestToken)}` : null);
  if (!actorScope) throw badRequest("Guest checkout requires the sb_guest cookie");

  const canonical = { quoteId: input.quoteId, cartId: input.cartId, contact: input.contact, address: input.address, paymentMethod: input.paymentMethod, acceptedTermsVersion: input.acceptedTermsVersion };
  const payloadHash = sha256(JSON.stringify(canonical));

  const existingKey = await prisma.idempotencyKey.findUnique({
    where: { actorScope_key: { actorScope, key: idempotencyKey } },
  });
  if (existingKey) {
    if (existingKey.payloadHash !== payloadHash) {
      throw conflict("Idempotency-Key was already used with a different payload");
    }
    return { replayed: true, response: (existingKey.responseBody ?? {}) as Record<string, unknown> };
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await prisma.$transaction(
        async (tx) => {
          const quote = await tx.checkoutQuote.findUnique({ where: { id: input.quoteId } });
          if (!quote || quote.usedAt || quote.expiresAt <= new Date() || quote.cartId !== input.cartId) {
            throw new QuoteInvalidError(input.cartId, input.address, quote?.couponCode ?? undefined);
          }
          const cart = await tx.cart.findUnique({
            where: { id: input.cartId },
            include: {
              items: {
                orderBy: { listingId: "asc" },
                include: {
                  listing: {
                    include: {
                      variant: { include: { model: true } },
                      condition: true,
                      warrantyPolicyVersion: true,
                    },
                  },
                },
              },
            },
          });
          if (!cart || cart.status !== "ACTIVE") throw notFound("Cart not found");
          if (cart.items.length === 0) throw unprocessable("Cart is empty");

          // Recompute totals from the DB quote (never trust client prices).
          const computed = await computeQuote(tx, input.cartId, input.address, quote.couponCode ?? undefined);
          if (computed.totalMinor !== quote.totalMinor || computed.subtotalMinor !== quote.subtotalMinor) {
            throw new QuoteInvalidError(input.cartId, input.address, quote.couponCode ?? undefined);
          }

          const now = new Date();
          const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);
          const isGuest = !req.userId;
          const trackingToken = isGuest ? randomToken() : null;

          // Order number: SB-YYYYMMDD-<seq>, seq from AppSetting order_seq, incremented in-tx.
          const seqSetting = await tx.appSetting.findUnique({ where: { key: "order_seq" } });
          const seq = settingNumber(seqSetting?.value ?? null, 0) + 1;
          await tx.appSetting.upsert({
            where: { key: "order_seq" },
            create: { key: "order_seq", value: seq },
            update: { value: seq },
          });
          const yyyymmdd = now.toISOString().slice(0, 10).replace(/-/g, "");
          const orderNumber = `SB-${yyyymmdd}-${String(seq).padStart(6, "0")}`;

          const order = await tx.order.create({
            data: {
              number: orderNumber,
              customerId: req.userId ?? null,
              guestTokenHash: isGuest && guestToken ? sha256(guestToken) : null,
              quoteId: quote.id,
              status: input.paymentMethod === "COD" ? "PLACED" : "PENDING_PAYMENT",
              paymentStatus: "UNPAID",
              paymentMethod: input.paymentMethod,
              currency: quote.currency,
              subtotalMinor: quote.subtotalMinor,
              discountMinor: quote.discountMinor,
              shippingMinor: quote.shippingMinor,
              taxMinor: quote.taxMinor,
              totalMinor: quote.totalMinor,
              addressSnapshot: asJson(input.address),
              contactSnapshot: asJson(input.contact),
              termsVersion: input.acceptedTermsVersion,
              trackingTokenHash: trackingToken ? sha256(trackingToken) : null,
            },
          });

          // Coupon redemption, atomic with the order: redeemCouponAtomic runs
          // in this same transaction, so a failed order rolls the redemption
          // back and a successful order can never double-redeem (conditional
          // usedCount increment + per-customer cap + unique [couponId, orderId]).
          if (computed.couponId) {
            await redeemCouponAtomic(tx, computed.couponId, order.id, req.userId ?? null, computed.subtotalMinor, computed.discountMinor);
          }

          const lineDiscounts = allocateDiscount(
            computed.lines.map((l) => l.lineTotalMinor),
            computed.discountMinor,
          );

          let totalCostMinor = 0n;
          for (let i = 0; i < cart.items.length; i++) {
            const item = cart.items[i];
            if (!item) continue;
            const listing = item.listing;
            const lineDiscount = lineDiscounts[i] ?? 0n;
            const lineTotal = mulQty(listing.priceMinor, item.quantity) - lineDiscount;
            const productSnapshot = {
              modelId: listing.variant.modelId,
              modelName: listing.variant.model.name,
              variantId: listing.variantId,
              variantSku: listing.variant.sku,
              variantName: listing.variant.name,
              conditionCode: listing.condition.code,
              conditionLabel: listing.condition.label,
              title: listing.title,
              slug: listing.slug,
              priceMinor: listing.priceMinor.toString(),
              trackingMode: listing.variant.trackingMode,
            };
            const warrantySnapshot = listing.warrantyPolicyVersion
              ? {
                  policyVersionId: listing.warrantyPolicyVersion.id,
                  durationDays: listing.warrantyPolicyVersion.durationDays,
                }
              : null;

            let costSnapshotMinor: bigint | null = null;
            let unitId: string | null = null;

            if (listing.variant.trackingMode === "SERIALIZED") {
              if (!listing.unitId) throw unprocessable(`Serialized listing ${listing.slug} has no unit`);
              unitId = listing.unitId;
              const unit = await tx.inventoryUnit.findUnique({ where: { id: unitId } });
              if (!unit) throw notFound("Inventory unit not found");
              costSnapshotMinor = unit.receivedCost;
              // Conditional unit transition AVAILABLE -> RESERVED (0 rows = sold out).
              const reserved = await tx.$executeRaw`
                UPDATE "InventoryUnit" SET status='RESERVED', version=version+1
                WHERE id=${unitId} AND status='AVAILABLE'`;
              if (Number(reserved) === 0) throw conflict(`Item ${listing.slug} is sold out`);
              const orderItem = await tx.orderItem.create({
                data: {
                  orderId: order.id,
                  listingId: listing.id,
                  unitId,
                  variantId: listing.variantId,
                  quantity: 1,
                  unitPriceMinor: listing.priceMinor,
                  discountMinor: lineDiscount,
                  lineTotalMinor: lineTotal,
                  costSnapshotMinor,
                  productSnapshot: asJson(productSnapshot),
                  warrantySnapshot: warrantySnapshot ? asJson(warrantySnapshot) : undefined,
                },
              });
              await tx.stockReservation.create({
                data: {
                  orderId: order.id,
                  unitId,
                  quantity: 1,
                  status: "ACTIVE",
                  expiresAt,
                },
              });
              await tx.orderAllocation.create({
                data: { orderItemId: orderItem.id, unitId, quantity: 1 },
              });
              await tx.stockMovement.create({
                data: {
                  unitId,
                  quantity: 1,
                  reason: "RESERVATION",
                  fromStatus: "AVAILABLE",
                  toStatus: "RESERVED",
                  sourceType: "ORDER",
                  sourceId: order.id,
                  actorId: req.userId ?? null,
                },
              });
              totalCostMinor += costSnapshotMinor;
              if (listing.warrantyPolicyVersion) {
                await tx.warrantyEntitlement.create({
                  data: {
                    orderItemId: orderItem.id,
                    policyVersionId: listing.warrantyPolicyVersion.id,
                    startAt: now,
                    endAt: new Date(now.getTime() + listing.warrantyPolicyVersion.durationDays * 86400000),
                    snapshot: asJson(warrantySnapshot),
                  },
                });
              }
            } else {
              // Quantity-tracked: reserve across balances, deterministic order,
              // conditional balance updates (0 rows = insufficient stock).
              const balances = await tx.inventoryBalance.findMany({
                where: { batch: { variantId: listing.variantId } },
                orderBy: { id: "asc" },
                include: { batch: true },
              });
              let remaining = item.quantity;
              const picks: { balanceId: string; qty: number; unitCost: bigint }[] = [];
              for (const balance of balances) {
                if (remaining <= 0) break;
                const free = balance.onHand - balance.reserved - balance.allocated - balance.unavailable;
                if (free <= 0) continue;
                const take = Math.min(free, remaining);
                const updated = await tx.$executeRaw`
                  UPDATE "InventoryBalance" SET reserved=reserved+${take}, version=version+1
                  WHERE id=${balance.id} AND ("onHand"-reserved-allocated-unavailable)>=${take}`;
                if (Number(updated) === 0) throw conflict(`Insufficient stock for ${listing.slug}`);
                picks.push({ balanceId: balance.id, qty: take, unitCost: balance.batch.unitCost });
                remaining -= take;
              }
              if (remaining > 0) throw conflict(`Insufficient stock for ${listing.slug}`);
              costSnapshotMinor = picks.reduce((sum, p) => sum + p.unitCost * BigInt(p.qty), 0n);
              const orderItem = await tx.orderItem.create({
                data: {
                  orderId: order.id,
                  listingId: listing.id,
                  unitId: null,
                  variantId: listing.variantId,
                  quantity: item.quantity,
                  unitPriceMinor: listing.priceMinor,
                  discountMinor: lineDiscount,
                  lineTotalMinor: lineTotal,
                  costSnapshotMinor,
                  productSnapshot: asJson(productSnapshot),
                  warrantySnapshot: warrantySnapshot ? asJson(warrantySnapshot) : undefined,
                },
              });
              for (const pick of picks) {
                await tx.stockReservation.create({
                  data: {
                    orderId: order.id,
                    balanceId: pick.balanceId,
                    quantity: pick.qty,
                    status: "ACTIVE",
                    expiresAt,
                  },
                });
                await tx.orderAllocation.create({
                  data: { orderItemId: orderItem.id, balanceId: pick.balanceId, quantity: pick.qty },
                });
                await tx.stockMovement.create({
                  data: {
                    batchId: balances.find((b) => b.id === pick.balanceId)?.batchId ?? null,
                    quantity: pick.qty,
                    reason: "RESERVATION",
                    sourceType: "ORDER",
                    sourceId: order.id,
                    actorId: req.userId ?? null,
                  },
                });
              }
              totalCostMinor += costSnapshotMinor;
              if (listing.warrantyPolicyVersion) {
                await tx.warrantyEntitlement.create({
                  data: {
                    orderItemId: orderItem.id,
                    policyVersionId: listing.warrantyPolicyVersion.id,
                    startAt: now,
                    endAt: new Date(now.getTime() + listing.warrantyPolicyVersion.durationDays * 86400000),
                    snapshot: asJson(warrantySnapshot),
                  },
                });
              }
            }
          }

          await tx.orderStatusHistory.create({
            data: {
              orderId: order.id,
              fromStatus: null,
              toStatus: order.status,
              actorId: req.userId ?? null,
              note: "Order placed",
            },
          });
          await tx.checkoutQuote.update({ where: { id: quote.id }, data: { usedAt: now } });
          await tx.cart.update({ where: { id: cart.id }, data: { status: "CONVERTED" } });
          await tx.outboxEvent.create({
            data: { type: "order.created", payload: asJson({ orderId: order.id, number: order.number, totalMinor: order.totalMinor.toString() }) },
          });

          // Invoice (DRAFT).
          const invoiceNumber = `INV-${yyyymmdd}-${String(seq).padStart(6, "0")}`;
          const invoice = await tx.invoice.create({
            data: {
              orderId: order.id,
              number: invoiceNumber,
              status: "DRAFT",
              subtotalMinor: quote.subtotalMinor,
              taxMinor: quote.taxMinor,
              totalMinor: quote.totalMinor,
              currency: quote.currency,
            },
          });
          for (const item of cart.items) {
            await tx.invoiceLine.create({
              data: {
                invoiceId: invoice.id,
                description: item.listing.title,
                quantity: item.quantity,
                unitPriceMinor: item.listing.priceMinor,
                lineTotalMinor: mulQty(item.listing.priceMinor, item.quantity),
              },
            });
          }

          // Balanced sale journal (DRAFT): debit AR / credit Revenue,
          // debit COGS / credit Inventory. Revenue line carries the order
          // total (incl. shipping + tax) so debits equal credits.
          const ar = await getOrCreateLedgerAccount(tx, "1100", "Accounts Receivable", "ASSET");
          const revenue = await getOrCreateLedgerAccount(tx, "4000", "Revenue", "REVENUE");
          const inventory = await getOrCreateLedgerAccount(tx, "1200", "Inventory", "ASSET");
          const cogs = await getOrCreateLedgerAccount(tx, "5000", "Cost of Goods Sold", "EXPENSE");
          const entry = await tx.journalEntry.create({
            data: {
              sourceType: "ORDER",
              sourceId: order.id,
              status: "DRAFT",
              memo: `Sale ${orderNumber}`,
            },
          });
          await tx.journalLine.createMany({
            data: [
              { entryId: entry.id, accountId: ar.id, debitMinor: quote.totalMinor, creditMinor: 0n },
              { entryId: entry.id, accountId: revenue.id, debitMinor: 0n, creditMinor: quote.totalMinor },
              { entryId: entry.id, accountId: cogs.id, debitMinor: totalCostMinor, creditMinor: 0n },
              { entryId: entry.id, accountId: inventory.id, debitMinor: 0n, creditMinor: totalCostMinor },
            ],
          });

          // Payment row. COD is not payment success: status stays UNPAID.
          const payment = await tx.payment.create({
            data: {
              orderId: order.id,
              method: input.paymentMethod,
              status: input.paymentMethod === "COD" ? "UNPAID" : "PENDING",
              amountMinor: quote.totalMinor,
              currency: quote.currency,
            },
          });

          const fullOrder = await tx.order.findUniqueOrThrow({
            where: { id: order.id },
            include: orderInclude,
          });
          return { order: serializeOrder(fullOrder), paymentId: payment.id, trackingToken };
        },
        { isolationLevel: "Serializable", maxWait: 10000, timeout: 30000 },
      );

      // Outside the tx: payment attempt via the adapter (never external calls inside the tx).
      let paymentAttempt: { attemptId: string; merchantRef: string; provider: string; redirectUrl: string } | null = null;
      if (input.paymentMethod !== "COD") {
        paymentAttempt = await createPaymentAttempt({
          paymentId: result.paymentId,
          orderId: result.order.id,
          orderNumber: result.order.number,
          amountMinor: result.order.totalMinor,
          currency: result.order.currency,
          method: input.paymentMethod,
        });
      }

      const response = toJsonSafe({
        order: result.order,
        trackingToken: result.trackingToken,
        paymentAttempt,
      }) as Record<string, unknown>;

      await prisma.idempotencyKey.upsert({
        where: { actorScope_key: { actorScope, key: idempotencyKey } },
        create: {
          actorScope,
          key: idempotencyKey,
          payloadHash,
          responseBody: response as Prisma.InputJsonValue,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
        update: { responseBody: response as Prisma.InputJsonValue },
      });
      return { replayed: false, response };
    } catch (err) {
      if (err instanceof QuoteInvalidError) {
        // Mint a fresh quote so the 409 carries a usable replacement quote id.
        const fresh = await createQuote(prisma, {
          cartId: err.cartId,
          address: err.address,
          couponCode: err.couponCode,
        }).catch(() => null);
        const freshId = fresh ? ` Fresh quote id: ${fresh.quote.id}.` : "";
        throw conflict(`Quote expired or already used.${freshId} Please retry checkout with the fresh quote.`);
      }
      if (isRetryableTxError(err) && attempt < 2) {
        lastError = err;
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Checkout failed after retries");
}

export async function createQuoteForRequest(input: QuoteInput) {
  const { quote, computed } = await createQuote(prisma, input);
  return serializeQuote(quote, computed);
}

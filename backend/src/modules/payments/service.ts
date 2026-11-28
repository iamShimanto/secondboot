import type { Request } from "express";
import { PaymentStatus, type Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { auditLog } from "../../lib/audit";
import { env } from "../../config/env";
import {
  badRequest,
  conflict,
  notFound,
  pageMeta,
  pagination,
  randomToken,
  sha256,
  unprocessable,
} from "../../lib/http";
import { toPaisa } from "../../lib/money";
import { PAYMENT_TRANSITIONS, assertTransition } from "../../lib/stateMachines";
import type { Tx } from "../checkout/service";
import type {
  ApproveRefundInput,
  CreateRefundInput,
  RefundItemInput,
  RejectRefundInput,
} from "./schemas";

export type PaymentWithRelations = Prisma.PaymentGetPayload<{
  include: { attempts: true; refunds: { include: { allocations: true } }; order: true };
}>;

export function serializePayment(p: PaymentWithRelations) {
  return {
    id: p.id,
    orderId: p.orderId,
    orderNumber: p.order.number,
    method: p.method,
    status: p.status,
    amountMinor: p.amountMinor,
    currency: p.currency,
    createdAt: p.createdAt,
    attempts: p.attempts.map((a) => ({
      id: a.id,
      provider: a.provider,
      merchantRef: a.merchantRef,
      providerRef: a.providerRef,
      status: a.status,
      redirectUrl: a.redirectUrl,
    })),
    refunds: p.refunds.map((r) => ({
      id: r.id,
      status: r.status,
      amountMinor: r.amountMinor,
      reason: r.reason,
      allocations: r.allocations.map((al) => ({
        id: al.id,
        orderItemId: al.orderItemId,
        quantity: al.quantity,
        amountMinor: al.amountMinor,
      })),
    })),
  };
}

const PAID_STATUSES = new Set(["VALID", "VALIDATED", "PAID", "SUCCESS", "VERIFIED", "COMPLETED"]);
const FAILED_STATUSES = new Set(["FAILED", "CANCELLED", "INVALID", "EXPIRED"]);

function parseProvidedAmountMinor(body: Record<string, unknown>): bigint | null {
  if (typeof body.amountMinor === "number" && Number.isInteger(body.amountMinor)) {
    return BigInt(body.amountMinor);
  }
  if (typeof body.amountMinor === "string" && /^\d+$/.test(body.amountMinor)) {
    return BigInt(body.amountMinor);
  }
  if (typeof body.amount === "number" || typeof body.amount === "string") {
    try {
      return toPaisa(String(body.amount));
    } catch {
      return null;
    }
  }
  return null;
}

async function verifySslcommerz(body: Record<string, unknown>): Promise<boolean> {
  const valId = body.val_id;
  if (typeof valId !== "string" || !env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWORD) {
    return false;
  }
  const base = env.SSLCOMMERZ_SANDBOX
    ? "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php"
    : "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php";
  const url = `${base}?val_id=${encodeURIComponent(valId)}&store_id=${encodeURIComponent(env.SSLCOMMERZ_STORE_ID)}&store_passwd=${encodeURIComponent(env.SSLCOMMERZ_STORE_PASSWORD)}&v=1&format=json`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return false;
    const data = (await res.json()) as Record<string, unknown>;
    return data.status === "VALID";
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export interface WebhookResult {
  received: boolean;
  duplicate?: boolean;
  verified?: boolean;
  reason?: string;
  paymentId?: string;
  orderId?: string;
}

/**
 * Payment webhook. The ProviderEvent is persisted FIRST (dedupe on eventKey);
 * verification happens only after that. Unknown references and mismatches are
 * acknowledged with 200 so the provider does not retry forever.
 */
export async function handlePaymentWebhook(
  provider: string,
  body: Record<string, unknown>,
): Promise<WebhookResult> {
  const ref = [body.ref, body.tran_id, body.merchantRef].find(
    (v): v is string => typeof v === "string" && v.length > 0,
  );
  if (provider === "local" && !ref) throw badRequest("body.ref is required for the local provider");

  const eventKey = `${provider}:${ref ?? randomToken(12)}`;
  const payloadHash = sha256(JSON.stringify(body));
  let event: { id: string };
  try {
    event = await prisma.providerEvent.create({
      data: { provider, eventKey, payloadHash, payload: body as Prisma.InputJsonValue, status: "PENDING" },
    });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") {
      return { received: true, duplicate: true };
    }
    throw err;
  }

  const attempt = ref
    ? await prisma.paymentAttempt.findFirst({
        where: { OR: [{ merchantRef: ref }, { providerRef: ref }] },
        include: { payment: { include: { order: true } } },
      })
    : null;
  if (!attempt) {
    return { received: true, verified: false, reason: "Unknown payment reference" };
  }
  const payment = attempt.payment;
  const order = payment.order;

  const statusRaw = typeof body.status === "string" ? body.status.toUpperCase() : "";
  const isPaid = PAID_STATUSES.has(statusRaw) || statusRaw === "VALID";
  const isFailed = FAILED_STATUSES.has(statusRaw);
  const providedAmount = parseProvidedAmountMinor(body);
  const providedCurrency = typeof body.currency === "string" ? body.currency.toUpperCase() : "BDT";
  const amountMatches = providedAmount === null || providedAmount === payment.amountMinor;
  const currencyMatches = providedCurrency === payment.currency.toUpperCase();

  if (provider === "sslcommerz") {
    if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWORD) {
      return { received: true, verified: false, reason: "SSLCommerz credentials not configured" };
    }
    const valid = await verifySslcommerz(body);
    if (!valid) {
      await prisma.providerEvent.update({ where: { id: event.id }, data: { status: "REJECTED" } });
      return { received: true, verified: false, reason: "SSLCommerz validation failed" };
    }
  }

  if (isPaid && (!amountMatches || !currencyMatches)) {
    // Mismatch: reject the event and record a discrepancy for reconciliation.
    await prisma.$transaction(async (tx) => {
      await tx.providerEvent.update({ where: { id: event.id }, data: { status: "REJECTED" } });
      const now = new Date();
      const start = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const reconciliation = await tx.paymentReconciliation.create({
        data: {
          provider,
          periodStart: start,
          periodEnd: now,
          providerTotalMinor: providedAmount ?? 0n,
          systemTotalMinor: payment.amountMinor,
          status: "MISMATCH",
        },
      });
      await tx.reconciliationDiscrepancy.create({
        data: {
          reconciliationId: reconciliation.id,
          reference: ref ?? eventKey,
          providerAmountMinor: providedAmount,
          systemAmountMinor: payment.amountMinor,
          note: `Amount/currency mismatch for payment ${payment.id} (order ${order.number})`,
        },
      });
    });
    return { received: true, verified: false, reason: "Amount or currency mismatch", paymentId: payment.id, orderId: order.id };
  }

  if (isPaid) {
    try {
      await prisma.$transaction(async (tx) => {
      // UNPAID cannot jump straight to VERIFIED_PAID in the state machine.
      if (payment.status === "UNPAID") {
        await tx.payment.update({ where: { id: payment.id }, data: { status: "PENDING" } });
      }
      assertTransition(PAYMENT_TRANSITIONS, payment.status === "UNPAID" ? "PENDING" : payment.status, "VERIFIED_PAID", "Payment");
      await tx.payment.update({ where: { id: payment.id }, data: { status: "VERIFIED_PAID" } });
      await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { status: "VERIFIED_PAID" } });
      if (order.status === "PENDING_PAYMENT") {
        await tx.order.update({ where: { id: order.id }, data: { status: "PLACED" } });
        await tx.orderStatusHistory.create({
          data: { orderId: order.id, fromStatus: "PENDING_PAYMENT", toStatus: "PLACED", actorId: null, note: "Payment verified" },
        });
      }
      await tx.providerEvent.update({ where: { id: event.id }, data: { status: "VERIFIED", verifiedAt: new Date() } });
      await tx.outboxEvent.create({
        data: { type: "payment.verified", payload: { paymentId: payment.id, orderId: order.id, provider } as Prisma.InputJsonValue },
      });
      });
    } catch (err) {
      // E.g. payment already VERIFIED_PAID / CANCELLED: acknowledge, do not retry.
      if ((err as { code?: string })?.code === "INVALID_TRANSITION") {
        return { received: true, verified: false, reason: `Payment in ${payment.status} cannot be verified`, paymentId: payment.id, orderId: order.id };
      }
      throw err;
    }
    return { received: true, verified: true, paymentId: payment.id, orderId: order.id };
  }

  if (isFailed) {
    await prisma.$transaction(async (tx) => {
      await tx.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } });
      await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { status: "FAILED" } });
      await tx.providerEvent.update({ where: { id: event.id }, data: { status: "PROCESSED" } });
    });
    return { received: true, verified: false, reason: "Payment failed", paymentId: payment.id, orderId: order.id };
  }

  return { received: true, verified: false, reason: `Unhandled webhook status: ${statusRaw || "unknown"}` };
}

export async function listAdminPayments(req: Request) {
  const { limit, offset } = pagination(req);
  const where: Prisma.PaymentWhereInput = {};
  if (typeof req.query.status === "string" && (Object.values(PaymentStatus) as string[]).includes(req.query.status)) {
    where.status = req.query.status as PaymentStatus;
  }
  if (typeof req.query.orderId === "string") where.orderId = req.query.orderId;
  const [total, payments] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: offset,
      take: limit,
      include: { attempts: true, refunds: { include: { allocations: true } }, order: true },
    }),
  ]);
  return { data: payments.map((p) => serializePayment(p)), meta: pageMeta(total, limit, offset) };
}

export async function getAdminPayment(paymentId: string) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { attempts: true, refunds: { include: { allocations: true } }, order: true },
  });
  if (!payment) throw notFound("Payment not found");
  return serializePayment(payment);
}

export async function reconcilePayment(
  req: Request,
  paymentId: string,
  reason?: string,
) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { attempts: true },
  });
  if (!payment) throw notFound("Payment not found");
  const provider = payment.attempts[0]?.provider ?? "local";
  const now = new Date();
  const periodStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  // Provider total: amounts carried in ProviderEvent payloads in the window.
  const events = await prisma.providerEvent.findMany({
    where: { provider, createdAt: { gte: periodStart, lte: now }, status: { in: ["VERIFIED", "PROCESSED"] } },
  });
  let providerTotalMinor = 0n;
  for (const e of events) {
    const payload = e.payload as Record<string, unknown>;
    const amount = parseProvidedAmountMinor(payload);
    if (amount !== null) providerTotalMinor += amount;
  }
  // System total: verified payments for the same provider in the window.
  const verified = await prisma.payment.findMany({
    where: {
      status: "VERIFIED_PAID",
      createdAt: { gte: periodStart, lte: now },
      attempts: { some: { provider } },
    },
    select: { amountMinor: true },
  });
  const systemTotalMinor = verified.reduce((sum, p) => sum + p.amountMinor, 0n);

  const reconciliation = await prisma.paymentReconciliation.create({
    data: {
      provider,
      periodStart,
      periodEnd: now,
      providerTotalMinor,
      systemTotalMinor,
      status: providerTotalMinor === systemTotalMinor ? "MATCHED" : "MISMATCH",
    },
  });
  if (providerTotalMinor !== systemTotalMinor) {
    await prisma.reconciliationDiscrepancy.create({
      data: {
        reconciliationId: reconciliation.id,
        reference: `${provider}:24h`,
        providerAmountMinor: providerTotalMinor,
        systemAmountMinor: systemTotalMinor,
        note: reason ?? "Provider total differs from system total in the last 24h",
      },
    });
  }
  await auditLog({ actorId: req.userId, action: "payments.reconcile", entityType: "Payment", entityId: payment.id, diff: { provider, providerTotalMinor: providerTotalMinor.toString(), systemTotalMinor: systemTotalMinor.toString() }, requestId: req.requestId });
  return {
    id: reconciliation.id,
    provider,
    periodStart,
    periodEnd: now,
    providerTotalMinor,
    systemTotalMinor,
    status: reconciliation.status,
  };
}

// ---------- Refunds (also used by the after-sales resolve flow) ----------

export async function sumPriorRefunds(client: Tx | typeof prisma, paymentId: string): Promise<bigint> {
  const refunds = await client.refund.findMany({
    where: { paymentId, status: { not: "REJECTED" } },
    select: { amountMinor: true },
  });
  return refunds.reduce((sum, r) => sum + r.amountMinor, 0n);
}

export async function refundedQtyForItem(
  client: Tx | typeof prisma,
  orderItemId: string,
): Promise<number> {
  const allocations = await client.refundAllocation.findMany({
    where: { orderItemId, refund: { status: { not: "REJECTED" } } },
    select: { quantity: true },
  });
  return allocations.reduce((sum, a) => sum + a.quantity, 0);
}

export async function validateAndCreateRefund(
  client: Tx | typeof prisma,
  paymentId: string,
  items: RefundItemInput[],
  reason: string,
) {
  const payment = await client.payment.findUnique({
    where: { id: paymentId },
    include: { order: { include: { items: true } } },
  });
  if (!payment) throw notFound("Payment not found");
  const totalMinor = items.reduce((sum, i) => sum + BigInt(i.amountMinor), 0n);
  const remaining = payment.amountMinor - (await sumPriorRefunds(client, paymentId));
  if (totalMinor > remaining) {
    throw unprocessable(`Refund of ${totalMinor} exceeds the remaining refundable ${remaining}`);
  }
  for (const item of items) {
    const orderItem = payment.order.items.find((oi) => oi.id === item.orderItemId);
    if (!orderItem) throw unprocessable(`Order item ${item.orderItemId} does not belong to this payment's order`);
    const already = await refundedQtyForItem(client, item.orderItemId);
    if (item.qty > orderItem.quantity - already) {
      throw unprocessable(`Refund qty ${item.qty} exceeds the refundable qty for order item ${item.orderItemId}`);
    }
  }
  const refund = await client.refund.create({
    data: {
      paymentId,
      status: "PENDING_APPROVAL",
      amountMinor: totalMinor,
      reason,
    },
  });
  for (const item of items) {
    await client.refundAllocation.create({
      data: {
        refundId: refund.id,
        orderItemId: item.orderItemId,
        amountMinor: BigInt(item.amountMinor),
        quantity: item.qty,
      },
    });
  }
  return refund;
}

async function applyRefundCompletion(client: Tx | typeof prisma, paymentId: string): Promise<void> {
  const payment = await client.payment.findUnique({ where: { id: paymentId } });
  if (!payment) return;
  const refunded = await sumPriorRefunds(client, paymentId);
  const status = refunded >= payment.amountMinor ? "REFUNDED" : "PARTIALLY_REFUNDED";
  await client.payment.update({ where: { id: paymentId }, data: { status } });
  await client.order.update({ where: { id: payment.orderId }, data: { paymentStatus: status } });
}

/**
 * Approve a refund and complete it. SSLCommerz has no refund API, so an
 * online SSLCommerz refund completes only via the manual workflow
 * (manualRefund=true); local/COD/ONLINE_LOCAL refunds complete immediately.
 */
export async function approveAndCompleteRefund(
  client: Tx | typeof prisma,
  refundId: string,
  opts: ApproveRefundInput,
  actorId?: string | null,
) {
  const refund = await client.refund.findUnique({
    where: { id: refundId },
    include: { payment: true },
  });
  if (!refund) throw notFound("Refund not found");
  if (refund.status !== "PENDING_APPROVAL" && refund.status !== "REQUESTED") {
    throw conflict(`Cannot approve a refund in ${refund.status}`);
  }
  const isSslcommerz = refund.payment.method === "ONLINE_SSLCOMMERZ";
  if (isSslcommerz && !opts.manualRefund) {
    throw unprocessable("SSLCommerz has no refund API — pass manualRefund=true once the refund was done manually");
  }
  await client.refund.update({
    where: { id: refund.id },
    data: { status: "APPROVED", approvedById: actorId ?? null },
  });
  const note = isSslcommerz
    ? "Manual SSLCommerz refund completed by finance"
    : "Refund completed via local adapter";
  await client.refund.update({
    where: { id: refund.id },
    data: { status: "COMPLETED" },
  });
  await applyRefundCompletion(client, refund.paymentId);
  return { refundId: refund.id, status: "COMPLETED", note };
}

export async function createRefund(input: CreateRefundInput) {
  const refund = await validateAndCreateRefund(prisma, input.paymentId, input.items, input.reason);
  return {
    id: refund.id,
    paymentId: refund.paymentId,
    status: refund.status,
    amountMinor: refund.amountMinor,
    reason: refund.reason,
  };
}

export async function approveRefund(req: Request, refundId: string, opts: ApproveRefundInput) {
  const result = await prisma.$transaction(async (tx) =>
    approveAndCompleteRefund(tx, refundId, opts, req.userId ?? null),
  );
  await auditLog({ actorId: req.userId, action: "payments.refund.approve", entityType: "Refund", entityId: refundId, diff: { status: "COMPLETED" }, requestId: req.requestId });
  return result;
}

export async function rejectRefund(req: Request, refundId: string, input: RejectRefundInput) {
  const refund = await prisma.refund.findUnique({ where: { id: refundId } });
  if (!refund) throw notFound("Refund not found");
  if (refund.status !== "PENDING_APPROVAL" && refund.status !== "REQUESTED" && refund.status !== "APPROVED") {
    throw conflict(`Cannot reject a refund in ${refund.status}`);
  }
  const updated = await prisma.refund.update({
    where: { id: refund.id },
    data: { status: "REJECTED", reason: input.reason ?? refund.reason },
  });
  await auditLog({ actorId: req.userId, action: "payments.refund.reject", entityType: "Refund", entityId: refund.id, diff: { status: "REJECTED" }, requestId: req.requestId });
  return { id: updated.id, paymentId: updated.paymentId, status: updated.status, amountMinor: updated.amountMinor, reason: updated.reason };
}

export async function listAdminRefunds(req: Request) {
  const { limit, offset } = pagination(req);
  const [total, refunds] = await Promise.all([
    prisma.refund.count(),
    prisma.refund.findMany({
      orderBy: { createdAt: "desc" },
      skip: offset,
      take: limit,
      include: { allocations: true, payment: { include: { order: true } } },
    }),
  ]);
  return {
    data: refunds.map((r) => ({
      id: r.id,
      paymentId: r.paymentId,
      orderId: r.payment.orderId,
      orderNumber: r.payment.order.number,
      status: r.status,
      amountMinor: r.amountMinor,
      reason: r.reason,
      allocations: r.allocations.map((a) => ({ id: a.id, orderItemId: a.orderItemId, quantity: a.quantity, amountMinor: a.amountMinor })),
    })),
    meta: pageMeta(total, limit, offset),
  };
}

export async function getAdminRefund(refundId: string) {
  const refund = await prisma.refund.findUnique({
    where: { id: refundId },
    include: { allocations: true, payment: { include: { order: true } } },
  });
  if (!refund) throw notFound("Refund not found");
  return {
    id: refund.id,
    paymentId: refund.paymentId,
    orderId: refund.payment.orderId,
    orderNumber: refund.payment.order.number,
    status: refund.status,
    amountMinor: refund.amountMinor,
    reason: refund.reason,
    allocations: refund.allocations.map((a) => ({ id: a.id, orderItemId: a.orderItemId, quantity: a.quantity, amountMinor: a.amountMinor })),
  };
}

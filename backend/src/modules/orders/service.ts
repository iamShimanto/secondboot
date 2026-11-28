import type { Request } from "express";
import { OrderStatus, PaymentStatus, type Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { auditLog } from "../../lib/audit";
import {
  badRequest,
  conflict,
  forbidden,
  notFound,
  pageMeta,
  pagination,
  sha256,
  unprocessable,
} from "../../lib/http";
import { assertTransition, ORDER_TRANSITIONS } from "../../lib/stateMachines";
import { isUuid } from "../../lib/admin-read";
import { createPaymentAttempt, orderInclude, serializeOrder, type Tx } from "../checkout/service";
import type { CancelOrderInput, OrderStatusInput, PaymentAttemptInput } from "./schemas";

const CANCELLABLE = ["PENDING_PAYMENT", "PLACED", "CONFIRMED", "PROCESSING", "PACKED"];

export function guestTokenFromRequest(req: Request): string | undefined {
  const q = req.query.token;
  if (typeof q === "string" && q.length > 0) return q;
  const h = req.header("x-guest-token");
  return h && h.length > 0 ? h : undefined;
}

/** Load an order the caller may see: owner, or a guest presenting the tracking token.
 * Accepts either the order UUID or its public number (SB-YYYYMMDD-NNNNNN) —
 * the checkout success page only ever knows the number, and the guest track
 * flow uses it too. A non-UUID, non-SB number 404s (never reaches Prisma). */
export async function loadOrderForCaller(req: Request, orderIdOrNumber: string) {
  const order = isUuid(orderIdOrNumber)
    ? await prisma.order.findUnique({ where: { id: orderIdOrNumber }, include: orderInclude })
    : orderIdOrNumber.startsWith("SB-")
      ? await prisma.order.findUnique({ where: { number: orderIdOrNumber }, include: orderInclude })
      : null;
  if (!order) throw notFound("Order not found");
  if (req.userId && order.customerId === req.userId) return order;
  const token = guestTokenFromRequest(req);
  if (token && order.trackingTokenHash && sha256(token) === order.trackingTokenHash) return order;
  throw notFound("Order not found");
}

export async function listOwnOrders(req: Request) {
  if (!req.userId) throw badRequest("Login required");
  const { limit, offset } = pagination(req);
  const where = { customerId: req.userId };
  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: offset,
      take: limit,
      include: orderInclude,
    }),
  ]);
  return { data: orders.map((o) => serializeOrder(o)), meta: pageMeta(total, limit, offset) };
}

export async function trackGuestOrder(number: string, token: string) {
  const order = await prisma.order.findUnique({ where: { number }, include: orderInclude });
  if (!order || !order.trackingTokenHash || sha256(token) !== order.trackingTokenHash) {
    // No enumeration: wrong number/token is indistinguishable from missing.
    throw notFound("Order not found");
  }
  return serializeOrder(order);
}

export async function createOrderPaymentAttempt(
  req: Request,
  orderId: string,
  input: PaymentAttemptInput,
) {
  const order = await loadOrderForCaller(req, orderId);
  if (order.status !== "PENDING_PAYMENT" && order.status !== "PLACED") {
    throw conflict(`Cannot start a payment attempt for an order in ${order.status}`);
  }
  const payments = await prisma.payment.findMany({
    where: { orderId: order.id },
    orderBy: { createdAt: "desc" },
  });
  if (payments.some((p) => p.status === "VERIFIED_PAID")) {
    throw conflict("Order is already paid");
  }
  let payment = payments[0];
  if (!payment) throw notFound("Payment not found for order");
  if (payment.method !== input.method) {
    payment = await prisma.payment.update({ where: { id: payment.id }, data: { method: input.method } });
  }
  const attempt = await createPaymentAttempt({
    paymentId: payment.id,
    orderId: order.id,
    orderNumber: order.number,
    amountMinor: payment.amountMinor,
    currency: payment.currency,
    method: input.method,
  });
  return { attemptId: attempt.attemptId, redirectUrl: attempt.redirectUrl, provider: attempt.provider, merchantRef: attempt.merchantRef };
}

export async function listAdminOrders(req: Request) {
  const { limit, offset } = pagination(req);
  const where: Prisma.OrderWhereInput = {};
  if (typeof req.query.status === "string" && (Object.values(OrderStatus) as string[]).includes(req.query.status)) {
    where.status = req.query.status as OrderStatus;
  }
  if (typeof req.query.paymentStatus === "string" && (Object.values(PaymentStatus) as string[]).includes(req.query.paymentStatus)) {
    where.paymentStatus = req.query.paymentStatus as PaymentStatus;
  }
  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: offset,
      take: limit,
      include: orderInclude,
    }),
  ]);
  return { data: orders.map((o) => serializeOrder(o)), meta: pageMeta(total, limit, offset) };
}

export async function getAdminOrder(orderIdOrNumber: string) {
  // Bug H §2: literal segments such as "cancellations"/"queue" used to reach
  // here and Prisma threw on the malformed UUID (500). Those routes are now
  // registered before /:id AND this guard 404s anything that is neither a
  // UUID nor an SB- order number.
  const order = isUuid(orderIdOrNumber)
    ? await prisma.order.findUnique({
        where: { id: orderIdOrNumber },
        include: {
          ...orderInclude,
          reservations: { include: { unit: true, balance: true } },
          returnRequests: { include: { items: true } },
        },
      })
    : orderIdOrNumber.startsWith("SB-")
      ? await prisma.order.findUnique({
          where: { number: orderIdOrNumber },
          include: {
            ...orderInclude,
            reservations: { include: { unit: true, balance: true } },
            returnRequests: { include: { items: true } },
          },
        })
      : null;
  if (!order) throw notFound("Order not found");
  return {
    ...serializeOrder(order),
    reservations: order.reservations.map((r) => ({
      id: r.id,
      unitId: r.unitId,
      balanceId: r.balanceId,
      quantity: r.quantity,
      status: r.status,
      expiresAt: r.expiresAt,
    })),
    returnRequests: order.returnRequests.map((r) => ({
      id: r.id,
      status: r.status,
      reason: r.reason,
      items: r.items.map((i) => ({ id: i.id, orderItemId: i.orderItemId, quantity: i.quantity, requestedResolution: i.requestedResolution })),
    })),
  };
}

async function convertReservations(tx: Tx, orderId: string): Promise<void> {
  const reservations = await tx.stockReservation.findMany({ where: { orderId, status: "ACTIVE" } });
  for (const r of reservations) {
    if (r.unitId) {
      const updated = await tx.$executeRaw`
        UPDATE "InventoryUnit" SET status='ALLOCATED', version=version+1
        WHERE id=${r.unitId} AND status='RESERVED'`;
      if (Number(updated) === 0) throw conflict(`Unit ${r.unitId} is no longer reserved`);
      await tx.stockMovement.create({
        data: { unitId: r.unitId, quantity: r.quantity, reason: "ALLOCATION", fromStatus: "RESERVED", toStatus: "ALLOCATED", sourceType: "ORDER", sourceId: orderId },
      });
    } else if (r.balanceId) {
      const updated = await tx.$executeRaw`
        UPDATE "InventoryBalance" SET reserved=reserved-${r.quantity}, allocated=allocated+${r.quantity}, version=version+1
        WHERE id=${r.balanceId} AND reserved>=${r.quantity}`;
      if (Number(updated) === 0) throw conflict("Reserved balance is no longer available");
      const balance = await tx.inventoryBalance.findUnique({ where: { id: r.balanceId } });
      await tx.stockMovement.create({
        data: { batchId: balance?.batchId ?? null, quantity: r.quantity, reason: "ALLOCATION", sourceType: "ORDER", sourceId: orderId },
      });
    }
    await tx.stockReservation.update({ where: { id: r.id }, data: { status: "CONVERTED" } });
  }
}

async function releaseReservations(tx: Tx, orderId: string): Promise<void> {
  const reservations = await tx.stockReservation.findMany({ where: { orderId, status: "ACTIVE" } });
  for (const r of reservations) {
    if (r.unitId) {
      await tx.$executeRaw`
        UPDATE "InventoryUnit" SET status='AVAILABLE', version=version+1
        WHERE id=${r.unitId} AND status='RESERVED'`;
      await tx.stockMovement.create({
        data: { unitId: r.unitId, quantity: r.quantity, reason: "RESERVATION", fromStatus: "RESERVED", toStatus: "AVAILABLE", sourceType: "ORDER", sourceId: orderId },
      });
    } else if (r.balanceId) {
      await tx.$executeRaw`
        UPDATE "InventoryBalance" SET reserved=reserved-${r.quantity}, version=version+1
        WHERE id=${r.balanceId} AND reserved>=${r.quantity}`;
      const balance = await tx.inventoryBalance.findUnique({ where: { id: r.balanceId } });
      await tx.stockMovement.create({
        data: { batchId: balance?.batchId ?? null, quantity: r.quantity, reason: "RESERVATION", sourceType: "ORDER", sourceId: orderId },
      });
    }
    await tx.stockReservation.update({ where: { id: r.id }, data: { status: "RELEASED" } });
  }
}

export async function confirmOrder(req: Request, orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { payments: true },
  });
  if (!order) throw notFound("Order not found");
  const paid = order.payments.some((p) => p.status === "VERIFIED_PAID");
  if (order.status === "PENDING_PAYMENT") {
    // Online orders only reach CONFIRMED once the payment is verified.
    if (!paid) throw conflict("Cannot confirm an unpaid order");
  } else if (order.status !== "PLACED") {
    throw conflict(`Cannot confirm an order in ${order.status}`);
  }
  if (order.paymentMethod !== "COD" && !paid) {
    throw conflict("Online payment must be VERIFIED_PAID before confirming");
  }
  const updated = await prisma.$transaction(async (tx) => {
    if (order.paymentMethod === "COD") {
      // COD: turn the checkout reservation into a firm allocation.
      await convertReservations(tx, order.id);
    }
    const next = await tx.order.update({
      where: { id: order.id },
      data: { status: "CONFIRMED" },
      include: orderInclude,
    });
    await tx.orderStatusHistory.create({
      data: { orderId: order.id, fromStatus: order.status, toStatus: "CONFIRMED", actorId: req.userId ?? null, note: "Order confirmed" },
    });
    return next;
  });
  await auditLog({ actorId: req.userId, action: "orders.confirm", entityType: "Order", entityId: order.id, diff: { from: order.status, to: "CONFIRMED" }, requestId: req.requestId });
  return serializeOrder(updated);
}

/** Shared cancellation core: release reservations, void unpaid payments,
 * record the request, move the order to CANCELLED with a history row.
 * Admin and customer cancel differ only in who may call and the default
 * reason — the state change is identical. */
async function applyCancellation(
  tx: Tx,
  order: { id: string; status: string },
  reason: string,
  actorId: string | null | undefined,
) {
  await releaseReservations(tx, order.id);
  await tx.payment.updateMany({
    where: { orderId: order.id, status: { in: ["UNPAID", "PENDING"] } },
    data: { status: "CANCELLED" },
  });
  await tx.cancellationRequest.create({
    data: { orderId: order.id, reason, status: "REQUESTED" },
  });
  const next = await tx.order.update({
    where: { id: order.id },
    data: { status: "CANCELLED" },
    include: orderInclude,
  });
  await tx.orderStatusHistory.create({
    data: { orderId: order.id, fromStatus: order.status, toStatus: "CANCELLED", actorId: actorId ?? null, note: reason },
  });
  return next;
}

export async function cancelOrder(req: Request, orderId: string, input: CancelOrderInput) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw notFound("Order not found");
  if (!CANCELLABLE.includes(order.status)) {
    throw conflict(`Cannot cancel an order in ${order.status}`);
  }
  const reason = input.reason ?? "Cancelled by admin";
  const updated = await prisma.$transaction(async (tx) => applyCancellation(tx, order, reason, req.userId));
  await auditLog({ actorId: req.userId, action: "orders.cancel", entityType: "Order", entityId: order.id, diff: { from: order.status, to: "CANCELLED" }, requestId: req.requestId });
  return serializeOrder(updated);
}

/** Find an order by UUID or public SB- number. Anything else 404s without
 * reaching Prisma (same guard as the admin/detail loaders). */
async function findOrderByIdOrNumber(orderIdOrNumber: string) {
  if (isUuid(orderIdOrNumber)) {
    return prisma.order.findUnique({ where: { id: orderIdOrNumber } });
  }
  if (orderIdOrNumber.startsWith("SB-")) {
    return prisma.order.findUnique({ where: { number: orderIdOrNumber } });
  }
  return null;
}

/** Customer cancel (POST /account/orders/cancel + /account/orders/:id/cancel).
 * Owner-only: a stranger's order — or a missing one — is the same 404, so
 * no order existence can be enumerated. Guest tracking tokens never
 * authorize a cancel; only the signed-in owner may. Same cancellable
 * states and reservation release as the admin cancel. */
export async function cancelOwnOrder(req: Request, orderIdOrNumber: string, input: CancelOrderInput) {
  if (!req.userId) throw notFound("Order not found");
  const order = await findOrderByIdOrNumber(orderIdOrNumber);
  if (!order || order.customerId !== req.userId) throw notFound("Order not found");
  if (!CANCELLABLE.includes(order.status)) {
    throw conflict(`Cannot cancel an order in ${order.status}`);
  }
  const reason = input.reason ?? "Cancelled by customer";
  const updated = await prisma.$transaction(async (tx) => applyCancellation(tx, order, reason, req.userId));
  await auditLog({ actorId: req.userId, action: "orders.cancel", entityType: "Order", entityId: order.id, diff: { from: order.status, to: "CANCELLED" }, requestId: req.requestId });
  return serializeOrder(updated);
}

export async function setOrderStatus(req: Request, orderId: string, input: OrderStatusInput) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw notFound("Order not found");
  if (order.status === input.toStatus) throw unprocessable(`Order is already ${input.toStatus}`);
  // assertTransition throws an INVALID_TRANSITION error (409); the global
  // error handler maps it to a 409 response.
  assertTransition(ORDER_TRANSITIONS, order.status, input.toStatus, "Order");
  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.order.update({
      where: { id: order.id },
      data: { status: input.toStatus },
      include: orderInclude,
    });
    await tx.orderStatusHistory.create({
      data: { orderId: order.id, fromStatus: order.status, toStatus: input.toStatus, actorId: req.userId ?? null, note: "Status updated by admin" },
    });
    return next;
  });
  await auditLog({ actorId: req.userId, action: "orders.update", entityType: "Order", entityId: order.id, diff: { from: order.status, to: input.toStatus }, requestId: req.requestId });
  return serializeOrder(updated);
}

export function assertCanAccessOrder(req: Request, order: { customerId: string | null }): void {
  if (req.userId && order.customerId === req.userId) return;
  throw forbidden("Order belongs to another customer");
}

// ---------- Admin: cancellations + queue (Bug H §2) ----------

const QUEUE_STATUSES: OrderStatus[] = ["PLACED", "CONFIRMED", "PROCESSING"];

/** Cancellation requests (from admin cancel / customer requests), newest
 * first, with the order they belong to. Orders cancelled without a request
 * row are still visible via GET /admin/orders?status=CANCELLED. */
export async function listOrderCancellations(req: Request) {
  const { limit, offset } = pagination(req);
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const where: Prisma.CancellationRequestWhereInput = status ? { status } : {};
  const [total, rows] = await Promise.all([
    prisma.cancellationRequest.count({ where }),
    prisma.cancellationRequest.findMany({
      where,
      include: { order: { select: { id: true, number: true, status: true, totalMinor: true, customerId: true, createdAt: true } } },
      orderBy: { createdAt: "desc" },
      skip: offset,
      take: limit,
    }),
  ]);
  return { data: rows, meta: pageMeta(total, limit, offset) };
}

/** Orders needing action: unfulfilled (PLACED/CONFIRMED/PROCESSING), oldest
 * first so the longest-waiting order is on top. ?status= narrows to one
 * allow-listed status. */
export async function listOrderQueue(req: Request) {
  const { limit, offset } = pagination(req);
  const requested = typeof req.query.status === "string" ? req.query.status : undefined;
  const statuses =
    requested && (Object.values(OrderStatus) as string[]).includes(requested)
      ? [requested as OrderStatus]
      : QUEUE_STATUSES;
  const where: Prisma.OrderWhereInput = { status: { in: statuses } };
  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: offset,
      take: limit,
      include: orderInclude,
    }),
  ]);
  return { data: orders.map((o) => serializeOrder(o)), meta: pageMeta(total, limit, offset) };
}

// ---------- Account: invoice / tracking / refunds / sessions (Bug H) ----------

/** Immutable invoice snapshot for one of the caller's own orders. Invoices
 * are created (DRAFT) by checkout for every order, so a missing invoice
 * means it was never issued — 404, not an empty object. */
export async function getAccountOrderInvoice(req: Request, orderIdOrNumber: string) {
  const order = await loadOrderForCaller(req, orderIdOrNumber);
  const invoice = await prisma.invoice.findFirst({
    where: { orderId: order.id },
    include: { lines: true, creditNotes: true },
    orderBy: { createdAt: "asc" },
  });
  if (!invoice) throw notFound("No invoice has been issued for this order yet");
  return { ...invoice, orderId: order.id, orderNumber: order.number };
}

/** Shipment timeline for one of the caller's own orders: status history +
 * per-shipment courier events and exceptions, in chronological order. */
export async function getAccountOrderTracking(req: Request, orderIdOrNumber: string) {
  const order = await loadOrderForCaller(req, orderIdOrNumber);
  const shipments = await prisma.shipment.findMany({
    where: { orderId: order.id },
    include: {
      items: true,
      courierEvents: { orderBy: { occurredAt: "asc" } },
      exceptions: true,
      pickLists: { include: { lines: true } },
      packingRecords: true,
    },
    orderBy: { createdAt: "asc" },
  });
  const timeline: { label: string; at: Date | null; kind: string }[] = [
    ...order.statusHistory.map((h) => ({
      label: `Order ${h.toStatus.toLowerCase().replace(/_/g, " ")}${h.note ? ` — ${h.note}` : ""}`,
      at: h.createdAt,
      kind: "order",
    })),
    ...shipments.flatMap((s) => [
      ...(s.dispatchedAt ? [{ label: `Shipment dispatched${s.trackingRef ? ` (${s.trackingRef})` : ""}`, at: s.dispatchedAt, kind: "shipment" }] : []),
      ...s.courierEvents.map((e) => ({ label: e.status, at: e.occurredAt, kind: "courier" })),
      ...s.exceptions.map((e) => ({ label: `Delivery exception: ${e.reason}`, at: e.createdAt, kind: "exception" })),
      ...(s.deliveredAt ? [{ label: "Shipment delivered", at: s.deliveredAt, kind: "shipment" }] : []),
    ]),
  ].sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
  return { order: serializeOrder(order), shipments, timeline };
}

function serializeOwnRefund(r: {
  id: string;
  paymentId: string;
  status: string;
  amountMinor: bigint;
  reason: string;
  createdAt: Date;
  updatedAt: Date;
  allocations: { id: string; orderItemId: string; quantity: number; amountMinor: bigint }[];
  payment: { orderId: string; order: { number: string } };
}) {
  return {
    id: r.id,
    paymentId: r.paymentId,
    orderId: r.payment.orderId,
    orderNumber: r.payment.order.number,
    status: r.status,
    amountMinor: r.amountMinor,
    reason: r.reason,
    allocations: r.allocations.map((a) => ({ id: a.id, orderItemId: a.orderItemId, quantity: a.quantity, amountMinor: a.amountMinor })),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export async function listOwnRefunds(req: Request) {
  if (!req.userId) throw badRequest("Login required");
  const { limit, offset } = pagination(req);
  const where: Prisma.RefundWhereInput = { payment: { order: { customerId: req.userId } } };
  const [total, refunds] = await Promise.all([
    prisma.refund.count({ where }),
    prisma.refund.findMany({
      where,
      include: { allocations: true, payment: { include: { order: { select: { number: true } } } } },
      orderBy: { createdAt: "desc" },
      skip: offset,
      take: limit,
    }),
  ]);
  return { data: refunds.map(serializeOwnRefund), meta: pageMeta(total, limit, offset) };
}

export async function getOwnRefund(req: Request, refundId: string) {
  if (!req.userId) throw badRequest("Login required");
  const refund = await prisma.refund.findUnique({
    where: { id: refundId },
    include: { allocations: true, payment: { include: { order: { select: { customerId: true, number: true } } } } },
  });
  if (!refund || refund.payment.order.customerId !== req.userId) throw notFound("Refund not found");
  return serializeOwnRefund(refund);
}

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
import { createPaymentAttempt, orderInclude, serializeOrder, type Tx } from "../checkout/service";
import type { CancelOrderInput, OrderStatusInput, PaymentAttemptInput } from "./schemas";

const CANCELLABLE = ["PENDING_PAYMENT", "PLACED", "CONFIRMED", "PROCESSING", "PACKED"];

export function guestTokenFromRequest(req: Request): string | undefined {
  const q = req.query.token;
  if (typeof q === "string" && q.length > 0) return q;
  const h = req.header("x-guest-token");
  return h && h.length > 0 ? h : undefined;
}

/** Load an order the caller may see: owner, or a guest presenting the tracking token. */
export async function loadOrderForCaller(req: Request, orderId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: orderInclude });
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

export async function getAdminOrder(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      ...orderInclude,
      reservations: { include: { unit: true, balance: true } },
      returnRequests: { include: { items: true } },
    },
  });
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

export async function cancelOrder(req: Request, orderId: string, input: CancelOrderInput) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw notFound("Order not found");
  if (!CANCELLABLE.includes(order.status)) {
    throw conflict(`Cannot cancel an order in ${order.status}`);
  }
  const updated = await prisma.$transaction(async (tx) => {
    await releaseReservations(tx, order.id);
    await tx.payment.updateMany({
      where: { orderId: order.id, status: { in: ["UNPAID", "PENDING"] } },
      data: { status: "CANCELLED" },
    });
    await tx.cancellationRequest.create({
      data: { orderId: order.id, reason: input.reason ?? "Cancelled by admin", status: "REQUESTED" },
    });
    const next = await tx.order.update({
      where: { id: order.id },
      data: { status: "CANCELLED" },
      include: orderInclude,
    });
    await tx.orderStatusHistory.create({
      data: { orderId: order.id, fromStatus: order.status, toStatus: "CANCELLED", actorId: req.userId ?? null, note: input.reason ?? "Cancelled" },
    });
    return next;
  });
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

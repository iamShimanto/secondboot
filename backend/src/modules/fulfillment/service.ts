import type { Request } from "express";
import { ShipmentStatus, type Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { auditLog } from "../../lib/audit";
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
import { ORDER_TRANSITIONS, PAYMENT_TRANSITIONS, assertTransition } from "../../lib/stateMachines";
import type { Tx } from "../checkout/service";
import type {
  CreateCodSettlementInput,
  CreateShipmentInput,
  PackShipmentInput,
  ReconcileCodSettlementInput,
  ShipmentExceptionInput,
} from "./schemas";

export type ShipmentWithRelations = Prisma.ShipmentGetPayload<{
  include: {
    items: { include: { orderItem: true } };
    pickLists: { include: { lines: true } };
    packingRecords: true;
    courierEvents: true;
    exceptions: true;
    codCollections: true;
  };
}>;

export function serializeShipment(s: ShipmentWithRelations) {
  return {
    id: s.id,
    orderId: s.orderId,
    warehouseId: s.warehouseId,
    provider: s.provider,
    status: s.status,
    trackingRef: s.trackingRef,
    courierRef: s.courierRef,
    dispatchedAt: s.dispatchedAt,
    deliveredAt: s.deliveredAt,
    createdAt: s.createdAt,
    items: s.items.map((i) => ({
      id: i.id,
      orderItemId: i.orderItemId,
      quantity: i.quantity,
      unitPriceMinor: i.orderItem.unitPriceMinor,
    })),
    pickLists: s.pickLists.map((p) => ({
      id: p.id,
      status: p.status,
      lines: p.lines.map((l) => ({ id: l.id, orderItemId: l.orderItemId, quantity: l.quantity, picked: l.picked })),
    })),
    packingRecords: s.packingRecords.map((p) => ({
      id: p.id,
      packedById: p.packedById,
      weightGrams: p.weightGrams,
      dimensions: p.dimensions,
      createdAt: p.createdAt,
    })),
    courierEvents: s.courierEvents.map((e) => ({
      id: e.id,
      provider: e.provider,
      eventKey: e.eventKey,
      status: e.status,
      occurredAt: e.occurredAt,
    })),
    exceptions: s.exceptions.map((e) => ({ id: e.id, reason: e.reason, resolution: e.resolution, createdAt: e.createdAt })),
    codCollections: s.codCollections.map((c) => ({
      id: c.id,
      orderId: c.orderId,
      amountMinor: c.amountMinor,
      status: c.status,
      collectedAt: c.collectedAt,
      settlementId: c.settlementId,
    })),
  };
}

const shipmentInclude = {
  items: { include: { orderItem: true } },
  pickLists: { include: { lines: true } },
  packingRecords: true,
  courierEvents: true,
  exceptions: true,
  codCollections: true,
} as const;

async function shippedQtyForItem(orderItemId: string): Promise<number> {
  const items = await prisma.shipmentItem.findMany({
    where: {
      orderItemId,
      shipment: { status: { notIn: ["FAILED", "RETURNED"] } },
    },
    select: { quantity: true },
  });
  return items.reduce((sum, i) => sum + i.quantity, 0);
}

export async function createShipment(req: Request, input: CreateShipmentInput) {
  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    include: { items: true },
  });
  if (!order) throw notFound("Order not found");
  if (order.status !== "CONFIRMED" && order.status !== "PROCESSING") {
    throw conflict(`Cannot ship an order in ${order.status}`);
  }
  const warehouse = await prisma.warehouse.findUnique({ where: { id: input.warehouseId } });
  if (!warehouse) throw notFound("Warehouse not found");
  for (const item of input.items) {
    const orderItem = order.items.find((oi) => oi.id === item.orderItemId);
    if (!orderItem) throw unprocessable(`Order item ${item.orderItemId} does not belong to this order`);
    const shipped = await shippedQtyForItem(item.orderItemId);
    if (item.quantity > orderItem.quantity - shipped) {
      throw unprocessable(`Cannot ship ${item.quantity} of order item ${item.orderItemId}: only ${orderItem.quantity - shipped} unshipped`);
    }
  }
  const shipment = await prisma.$transaction(async (tx) => {
    const created = await tx.shipment.create({
      data: {
        orderId: order.id,
        warehouseId: input.warehouseId,
        provider: input.provider ?? "manual",
        status: "PENDING",
        trackingRef: `TRK-${randomToken(8).toUpperCase()}`,
      },
    });
    for (const item of input.items) {
      await tx.shipmentItem.create({
        data: { shipmentId: created.id, orderItemId: item.orderItemId, quantity: item.quantity },
      });
    }
    const pickList = await tx.pickList.create({
      data: { shipmentId: created.id, status: "PENDING" },
    });
    for (const item of input.items) {
      await tx.pickLine.create({
        data: { pickListId: pickList.id, orderItemId: item.orderItemId, quantity: item.quantity },
      });
    }
    if (order.status === "CONFIRMED") {
      await tx.order.update({ where: { id: order.id }, data: { status: "PROCESSING" } });
      await tx.orderStatusHistory.create({
        data: { orderId: order.id, fromStatus: "CONFIRMED", toStatus: "PROCESSING", actorId: req.userId ?? null, note: `Shipment ${created.id} created` },
      });
    }
    return tx.shipment.findUniqueOrThrow({ where: { id: created.id }, include: shipmentInclude });
  });
  await auditLog({ actorId: req.userId, action: "fulfillment.create", entityType: "Shipment", entityId: shipment.id, diff: { orderId: order.id }, requestId: req.requestId });
  return serializeShipment(shipment);
}

export async function listShipments(req: Request) {
  const { limit, offset } = pagination(req);
  const where: Prisma.ShipmentWhereInput = {};
  if (typeof req.query.status === "string" && (Object.values(ShipmentStatus) as string[]).includes(req.query.status)) {
    where.status = req.query.status as ShipmentStatus;
  }
  if (typeof req.query.orderId === "string") where.orderId = req.query.orderId;
  if (typeof req.query.warehouseId === "string") where.warehouseId = req.query.warehouseId;
  const [total, shipments] = await Promise.all([
    prisma.shipment.count({ where }),
    prisma.shipment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: offset,
      take: limit,
      include: shipmentInclude,
    }),
  ]);
  return { data: shipments.map((s) => serializeShipment(s)), meta: pageMeta(total, limit, offset) };
}

export async function getShipment(shipmentId: string) {
  const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId }, include: shipmentInclude });
  if (!shipment) throw notFound("Shipment not found");
  return serializeShipment(shipment);
}

export async function pickShipment(req: Request, shipmentId: string) {
  const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId }, include: { pickLists: true } });
  if (!shipment) throw notFound("Shipment not found");
  if (shipment.status !== "PENDING") throw conflict(`Cannot pick a shipment in ${shipment.status}`);
  const updated = await prisma.$transaction(async (tx) => {
    for (const list of shipment.pickLists) {
      await tx.pickLine.updateMany({ where: { pickListId: list.id }, data: { picked: true } });
      await tx.pickList.update({ where: { id: list.id }, data: { status: "PICKED" } });
    }
    return tx.shipment.update({ where: { id: shipment.id }, data: { status: "PICKED" }, include: shipmentInclude });
  });
  await auditLog({ actorId: req.userId, action: "fulfillment.pick", entityType: "Shipment", entityId: shipment.id, diff: { to: "PICKED" }, requestId: req.requestId });
  return serializeShipment(updated);
}

export async function packShipment(req: Request, shipmentId: string, input: PackShipmentInput) {
  const shipment = await prisma.shipment.findUnique({
    where: { id: shipmentId },
    include: { order: true },
  });
  if (!shipment) throw notFound("Shipment not found");
  if (shipment.status !== "PICKED") throw conflict(`Cannot pack a shipment in ${shipment.status}`);
  const updated = await prisma.$transaction(async (tx) => {
    await tx.packingRecord.create({
      data: {
        shipmentId: shipment.id,
        packedById: req.userId ?? null,
        weightGrams: input.weightGrams ?? null,
        dimensions: input.dimensions ?? null,
      },
    });
    if (shipment.order.status === "PROCESSING") {
      await tx.order.update({ where: { id: shipment.orderId }, data: { status: "PACKED" } });
      await tx.orderStatusHistory.create({
        data: { orderId: shipment.orderId, fromStatus: "PROCESSING", toStatus: "PACKED", actorId: req.userId ?? null, note: `Shipment ${shipment.id} packed` },
      });
    }
    return tx.shipment.update({ where: { id: shipment.id }, data: { status: "PACKED" }, include: shipmentInclude });
  });
  await auditLog({ actorId: req.userId, action: "fulfillment.pack", entityType: "Shipment", entityId: shipment.id, diff: { to: "PACKED" }, requestId: req.requestId });
  return serializeShipment(updated);
}

async function dispatchAllocations(tx: Tx, shipmentId: string): Promise<void> {
  const items = await tx.shipmentItem.findMany({
    where: { shipmentId },
    include: { orderItem: { include: { allocations: true } } },
  });
  for (const item of items) {
    for (const alloc of item.orderItem.allocations) {
      if (alloc.unitId) {
        const updated = await tx.$executeRaw`
          UPDATE "InventoryUnit" SET status='DISPATCHED', version=version+1
          WHERE id=${alloc.unitId} AND status='ALLOCATED'`;
        if (Number(updated) === 0) throw conflict(`Unit ${alloc.unitId} is not ALLOCATED`);
        await tx.stockMovement.create({
          data: { unitId: alloc.unitId, quantity: alloc.quantity, reason: "DISPATCH", fromStatus: "ALLOCATED", toStatus: "DISPATCHED", sourceType: "SHIPMENT", sourceId: shipmentId },
        });
      } else if (alloc.balanceId) {
        const updated = await tx.$executeRaw`
          UPDATE "InventoryBalance" SET "onHand"="onHand"-${alloc.quantity}, allocated=allocated-${alloc.quantity}, version=version+1
          WHERE id=${alloc.balanceId} AND "onHand">=${alloc.quantity} AND allocated>=${alloc.quantity}`;
        if (Number(updated) === 0) throw conflict("Balance cannot cover the dispatched quantity");
        const balance = await tx.inventoryBalance.findUnique({ where: { id: alloc.balanceId } });
        await tx.stockMovement.create({
          data: { batchId: balance?.batchId ?? null, quantity: alloc.quantity, reason: "DISPATCH", sourceType: "SHIPMENT", sourceId: shipmentId },
        });
      }
    }
  }
}

export async function dispatchShipment(req: Request, shipmentId: string) {
  const shipment = await prisma.shipment.findUnique({
    where: { id: shipmentId },
    include: { order: true },
  });
  if (!shipment) throw notFound("Shipment not found");
  if (shipment.status !== "PACKED") throw conflict(`Cannot dispatch a shipment in ${shipment.status}`);
  assertTransition(ORDER_TRANSITIONS, shipment.order.status, "SHIPPED", "Order");
  const updated = await prisma.$transaction(async (tx) => {
    await dispatchAllocations(tx, shipment.id);
    if (shipment.order.paymentMethod === "COD") {
      const existing = await tx.cODCollection.findFirst({ where: { shipmentId: shipment.id } });
      if (!existing) {
        await tx.cODCollection.create({
          data: { shipmentId: shipment.id, orderId: shipment.orderId, amountMinor: shipment.order.totalMinor, status: "EXPECTED" },
        });
      }
    }
    await tx.order.update({ where: { id: shipment.orderId }, data: { status: "SHIPPED" } });
    await tx.orderStatusHistory.create({
      data: { orderId: shipment.orderId, fromStatus: shipment.order.status, toStatus: "SHIPPED", actorId: req.userId ?? null, note: `Shipment ${shipment.id} dispatched` },
    });
    return tx.shipment.update({
      where: { id: shipment.id },
      data: { status: "DISPATCHED", dispatchedAt: new Date() },
      include: shipmentInclude,
    });
  });
  await auditLog({ actorId: req.userId, action: "fulfillment.dispatch", entityType: "Shipment", entityId: shipment.id, diff: { to: "DISPATCHED" }, requestId: req.requestId });
  return serializeShipment(updated);
}

/**
 * OBS-2: flip every allocated serialized unit on the shipment from DISPATCHED
 * to SOLD (spec §8 unit lifecycle ends … → DISPATCHED → SOLD). Guarded UPDATE
 * like dispatchAllocations: only flips units currently DISPATCHED, so the
 * step is idempotent and never resurrects an already-SOLD or QUARANTINED
 * (failed-delivery) unit.
 */
async function markAllocatedUnitsSold(tx: Tx, shipmentId: string): Promise<void> {
  const items = await tx.shipmentItem.findMany({
    where: { shipmentId },
    include: { orderItem: { include: { allocations: true } } },
  });
  for (const item of items) {
    for (const alloc of item.orderItem.allocations) {
      if (!alloc.unitId) continue;
      const moved = await tx.$executeRaw`
        UPDATE "InventoryUnit" SET status='SOLD', version=version+1
        WHERE id=${alloc.unitId} AND status='DISPATCHED'`;
      if (Number(moved) > 0) {
        await tx.stockMovement.create({
          data: { unitId: alloc.unitId, quantity: alloc.quantity, reason: "SALE", fromStatus: "DISPATCHED", toStatus: "SOLD", sourceType: "SHIPMENT", sourceId: shipmentId },
        });
      }
    }
  }
}

/**
 * OBS-2: COD cash in hand is payment success (spec: "COD order confirmation
 * is not payment success"). Mark the order's COD Payment row VERIFIED_PAID
 * and the order's paymentStatus with it. Only the COD row, oldest first;
 * already-VERIFIED_PAID or missing rows are a no-op. Mirrors the payments
 * webhook idiom: UNPAID cannot jump straight to VERIFIED_PAID, so it steps
 * through PENDING first. Payments in any other state (e.g. FAILED,
 * CANCELLED, refunded) are left alone — settling must never break delivery.
 */
async function settleCodPayment(tx: Tx, orderId: string): Promise<void> {
  const payment = await tx.payment.findFirst({
    where: { orderId, method: "COD" },
    orderBy: { createdAt: "asc" },
  });
  if (!payment || payment.status === "VERIFIED_PAID") return;
  if (payment.status !== "UNPAID" && payment.status !== "PENDING") return;
  // UNPAID cannot jump straight to VERIFIED_PAID in the state machine.
  if (payment.status === "UNPAID") {
    await tx.payment.update({ where: { id: payment.id }, data: { status: "PENDING" } });
  }
  assertTransition(PAYMENT_TRANSITIONS, payment.status === "UNPAID" ? "PENDING" : payment.status, "VERIFIED_PAID", "Payment");
  await tx.payment.update({ where: { id: payment.id }, data: { status: "VERIFIED_PAID" } });
  await tx.order.update({ where: { id: orderId }, data: { paymentStatus: "VERIFIED_PAID" } });
}

async function markDelivered(tx: Tx, shipmentId: string, actorId?: string | null): Promise<void> {
  const shipment = await tx.shipment.findUnique({
    where: { id: shipmentId },
    include: { order: true },
  });
  if (!shipment) throw notFound("Shipment not found");
  await tx.shipment.update({
    where: { id: shipment.id },
    data: { status: "DELIVERED", deliveredAt: new Date() },
  });
  if (shipment.order.status === "SHIPPED") {
    await tx.order.update({ where: { id: shipment.orderId }, data: { status: "DELIVERED" } });
    await tx.orderStatusHistory.create({
      data: { orderId: shipment.orderId, fromStatus: "SHIPPED", toStatus: "DELIVERED", actorId: actorId ?? null, note: `Shipment ${shipment.id} delivered` },
    });
  }
  if (shipment.order.paymentMethod === "COD") {
    await tx.cODCollection.updateMany({
      where: { shipmentId: shipment.id, status: "EXPECTED" },
      data: { status: "COLLECTED", collectedAt: new Date(), collectedById: actorId ?? null },
    });
  }
  // Delivered units are sold — for every delivered shipment (online orders
  // too, their units also end at SOLD).
  await markAllocatedUnitsSold(tx, shipment.id);
  // COD: cash collected for this shipment means the payment is verified —
  // whether it was auto-collected just above or collected earlier manually.
  if (shipment.order.paymentMethod === "COD") {
    const collected = await tx.cODCollection.findFirst({
      where: { shipmentId: shipment.id, status: "COLLECTED" },
    });
    if (collected) await settleCodPayment(tx, shipment.orderId);
  }
}

export async function deliverShipment(req: Request, shipmentId: string) {
  const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId } });
  if (!shipment) throw notFound("Shipment not found");
  if (shipment.status !== "DISPATCHED" && shipment.status !== "IN_TRANSIT") {
    throw conflict(`Cannot mark delivered a shipment in ${shipment.status}`);
  }
  await prisma.$transaction(async (tx) => markDelivered(tx, shipment.id, req.userId ?? null));
  await auditLog({ actorId: req.userId, action: "fulfillment.deliver", entityType: "Shipment", entityId: shipment.id, diff: { to: "DELIVERED" }, requestId: req.requestId });
  return getShipment(shipmentId);
}

export async function shipmentException(req: Request, shipmentId: string, input: ShipmentExceptionInput) {
  const shipment = await prisma.shipment.findUnique({
    where: { id: shipmentId },
    include: { items: { include: { orderItem: { include: { allocations: true } } } } },
  });
  if (!shipment) throw notFound("Shipment not found");
  if (shipment.status === "DELIVERED" || shipment.status === "FAILED") {
    throw conflict(`Cannot raise an exception for a shipment in ${shipment.status}`);
  }
  const updated = await prisma.$transaction(async (tx) => {
    await tx.deliveryException.create({
      data: { shipmentId: shipment.id, reason: input.reason },
    });
    // Failed-delivery path: dispatched units go to QUARANTINE for re-inspection.
    for (const item of shipment.items) {
      for (const alloc of item.orderItem.allocations) {
        if (!alloc.unitId) continue;
        const moved = await tx.$executeRaw`
          UPDATE "InventoryUnit" SET status='QUARANTINE', version=version+1
          WHERE id=${alloc.unitId} AND status IN ('DISPATCHED', 'ALLOCATED')`;
        if (Number(moved) > 0) {
          await tx.stockMovement.create({
            data: { unitId: alloc.unitId, quantity: alloc.quantity, reason: "RETURN", fromStatus: "DISPATCHED", toStatus: "QUARANTINE", sourceType: "SHIPMENT", sourceId: shipment.id },
          });
        }
      }
    }
    return tx.shipment.update({ where: { id: shipment.id }, data: { status: "FAILED" }, include: shipmentInclude });
  });
  // The order stays SHIPPED: a failed delivery is retried, not cancelled.
  await auditLog({ actorId: req.userId, action: "fulfillment.exception", entityType: "Shipment", entityId: shipment.id, diff: { reason: input.reason }, requestId: req.requestId });
  return serializeShipment(updated);
}

// ---------- Courier webhook ----------

function mapCourierStatus(raw: string): string | null {
  switch (raw.toUpperCase()) {
    case "DELIVERED":
      return "DELIVERED";
    case "IN_TRANSIT":
    case "OUT_FOR_DELIVERY":
    case "SHIPPED":
    case "PICKED_UP":
      return "IN_TRANSIT";
    case "FAILED":
    case "DELIVERY_FAILED":
    case "LOST":
      return "FAILED";
    case "RETURNED":
      return "RETURNED";
    case "RETURNING":
      return "RETURNING";
    default:
      return null;
  }
}

export async function handleCourierWebhook(
  provider: string,
  body: Record<string, unknown>,
): Promise<{ received: boolean; duplicate?: boolean; shipmentId?: string; status?: string }> {
  const ref = [body.shipmentId, body.trackingRef, body.tracking_ref, body.courierRef].find(
    (v): v is string => typeof v === "string" && v.length > 0,
  );
  if (!ref) throw badRequest("Courier webhook must carry shipmentId or trackingRef");
  const eventKey = `${provider}:${typeof body.event_id === "string" ? body.event_id : `${ref}:${sha256(JSON.stringify(body)).slice(0, 12)}`}`;
  const statusRaw = typeof body.status === "string" ? body.status : "";
  const mapped = mapCourierStatus(statusRaw);
  const shipment = await prisma.shipment.findFirst({
    where: { OR: [{ id: ref }, { trackingRef: ref }, { courierRef: ref }] },
  });
  if (!shipment) return { received: true, status: mapped ?? undefined };
  try {
    await prisma.courierEvent.create({
      data: {
        shipmentId: shipment.id,
        provider,
        eventKey,
        status: mapped ?? statusRaw,
        payload: body as Prisma.InputJsonValue,
      },
    });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") return { received: true, duplicate: true, shipmentId: shipment.id };
    throw err;
  }
  if (!mapped) return { received: true, shipmentId: shipment.id };
  if (mapped === "DELIVERED") {
    await prisma.$transaction(async (tx) => markDelivered(tx, shipment.id, null));
    return { received: true, shipmentId: shipment.id, status: "DELIVERED" };
  }
  await prisma.shipment.update({ where: { id: shipment.id }, data: { status: mapped as ShipmentStatus } });
  return { received: true, shipmentId: shipment.id, status: mapped };
}

// ---------- COD ----------

export async function collectCod(req: Request, collectionId: string) {
  const collection = await prisma.cODCollection.findUnique({ where: { id: collectionId } });
  if (!collection) throw notFound("COD collection not found");
  if (collection.status !== "EXPECTED") throw conflict(`Cannot collect a COD collection in ${collection.status}`);
  // Collecting the cash means the COD payment is verified: wrap the
  // collection update + payment marking in one transaction so they cannot
  // diverge (OBS-2).
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.cODCollection.update({
      where: { id: collection.id },
      data: { status: "COLLECTED", collectedAt: new Date(), collectedById: req.userId ?? null },
    });
    await settleCodPayment(tx, collection.orderId);
    return row;
  });
  await auditLog({ actorId: req.userId, action: "fulfillment.cod", entityType: "CODCollection", entityId: collection.id, diff: { to: "COLLECTED" }, requestId: req.requestId });
  return updated;
}

export async function createCodSettlement(input: CreateCodSettlementInput) {
  const periodStart = new Date(input.periodStart);
  const periodEnd = new Date(input.periodEnd);
  const collections = await prisma.cODCollection.findMany({
    where: { status: "COLLECTED", collectedAt: { gte: periodStart, lte: periodEnd }, settlementId: null },
    orderBy: { collectedAt: "asc" },
  });
  if (collections.length === 0) throw unprocessable("No collected COD collections in the given period");
  const totalMinor = collections.reduce((sum, c) => sum + c.amountMinor, 0n);
  const settlement = await prisma.$transaction(async (tx) => {
    const created = await tx.cODSettlement.create({
      data: { status: "EXPECTED", periodStart, periodEnd, totalMinor },
    });
    for (const c of collections) {
      await tx.cODSettlementLine.create({
        data: { settlementId: created.id, collectionId: c.id, amountMinor: c.amountMinor },
      });
      await tx.cODCollection.update({ where: { id: c.id }, data: { settlementId: created.id } });
    }
    return created;
  });
  return {
    id: settlement.id,
    status: settlement.status,
    periodStart: settlement.periodStart,
    periodEnd: settlement.periodEnd,
    totalMinor: settlement.totalMinor,
    collectionIds: collections.map((c) => c.id),
  };
}

export async function reconcileCodSettlement(
  req: Request,
  settlementId: string,
  input: ReconcileCodSettlementInput,
) {
  const settlement = await prisma.cODSettlement.findUnique({
    where: { id: settlementId },
    include: { lines: true, collections: true },
  });
  if (!settlement) throw notFound("COD settlement not found");
  if (settlement.status === "RECONCILED" || settlement.status === "DISPUTED") {
    throw conflict(`Settlement is already ${settlement.status}`);
  }
  const remitted = input.remittedTotalMinor !== undefined ? BigInt(input.remittedTotalMinor) : settlement.totalMinor;
  const diff = remitted - settlement.totalMinor;
  const updated = await prisma.$transaction(async (tx) => {
    for (const adj of input.adjustments ?? []) {
      await tx.settlementAdjustment.create({
        data: { settlementId: settlement.id, amountMinor: BigInt(adj.amountMinor), reason: adj.reason },
      });
    }
    if (diff !== 0n) {
      await tx.settlementAdjustment.create({
        data: { settlementId: settlement.id, amountMinor: diff, reason: "Reconciliation difference vs remitted total" },
      });
    }
    const status = diff === 0n ? "RECONCILED" : "DISPUTED";
    if (status === "RECONCILED") {
      await tx.cODCollection.updateMany({
        where: { settlementId: settlement.id },
        data: { status: "REMITTED" },
      });
    }
    return tx.cODSettlement.update({ where: { id: settlement.id }, data: { status } });
  });
  await auditLog({ actorId: req.userId, action: "fulfillment.cod", entityType: "CODSettlement", entityId: settlement.id, diff: { to: updated.status }, requestId: req.requestId });
  return {
    id: updated.id,
    status: updated.status,
    periodStart: updated.periodStart,
    periodEnd: updated.periodEnd,
    totalMinor: updated.totalMinor,
    remittedTotalMinor: remitted,
    differenceMinor: diff,
  };
}

// Phase C: single-GETs for the COD detail pages (collect / reconcile had
// nowhere to live without them).
export async function getCodCollection(id: string) {
  const row = await prisma.cODCollection.findUnique({ where: { id } });
  if (!row) throw notFound("COD collection not found");
  return row;
}

export async function getCodSettlement(id: string) {
  const row = await prisma.cODSettlement.findUnique({
    where: { id },
    include: { lines: true, adjustments: true, collections: { select: { id: true, status: true, amountMinor: true } } },
  });
  if (!row) throw notFound("COD settlement not found");
  return row;
}

export async function listCodCollections(req: Request) {
  const { limit, offset } = pagination(req);
  const where: Prisma.CODCollectionWhereInput = {};
  if (typeof req.query.status === "string") where.status = req.query.status;
  if (typeof req.query.orderId === "string") where.orderId = req.query.orderId;
  const [total, rows] = await Promise.all([
    prisma.cODCollection.count({ where }),
    prisma.cODCollection.findMany({ where, orderBy: { createdAt: "desc" }, skip: offset, take: limit }),
  ]);
  return { data: rows, meta: pageMeta(total, limit, offset) };
}

export async function listCodSettlements(req: Request) {
  const { limit, offset } = pagination(req);
  const [total, rows] = await Promise.all([
    prisma.cODSettlement.count(),
    prisma.cODSettlement.findMany({
      orderBy: { createdAt: "desc" },
      skip: offset,
      take: limit,
      include: { lines: true, adjustments: true, collections: { select: { id: true, status: true, amountMinor: true } } },
    }),
  ]);
  return { data: rows, meta: pageMeta(total, limit, offset) };
}

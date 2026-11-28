import type { Request } from "express";
import { ReturnStatus, WarrantyClaimStatus, type Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { auditLog } from "../../lib/audit";
import {
  ApiError,
  conflict,
  notFound,
  pageMeta,
  pagination,
  sha256,
  unprocessable,
} from "../../lib/http";
import { RETURN_TRANSITIONS, assertTransition } from "../../lib/stateMachines";
import type { Tx } from "../checkout/service";
import { guestTokenFromRequest, loadOrderForCaller } from "../orders/service";
import {
  approveAndCompleteRefund,
  validateAndCreateRefund,
} from "../payments/service";
import type {
  CompleteJobInput,
  CreateReturnInput,
  CreateWarrantyClaimInput,
  CreateWarrantyPolicyInput,
  DiagnoseJobInput,
  InspectReturnInput,
  RejectReturnInput,
  ResolveClaimInput,
  ResolveReturnInput,
  WarrantyPolicyVersionInput,
} from "./schemas";

// ---------- Serializers ----------

export type ReturnWithRelations = Prisma.ReturnRequestGetPayload<{
  include: { items: true; history: true };
}>;

export function serializeReturn(r: ReturnWithRelations) {
  return {
    id: r.id,
    orderId: r.orderId,
    status: r.status,
    reason: r.reason,
    createdAt: r.createdAt,
    items: r.items.map((i) => ({
      id: i.id,
      orderItemId: i.orderItemId,
      quantity: i.quantity,
      requestedResolution: i.requestedResolution,
    })),
    history: r.history.map((h) => ({
      id: h.id,
      action: h.action,
      actorId: h.actorId,
      note: h.note,
      createdAt: h.createdAt,
    })),
  };
}

export type ClaimWithRelations = Prisma.WarrantyClaimGetPayload<{
  include: { items: true; serviceJobs: true; history: true; entitlement: true };
}>;

export function serializeClaim(c: ClaimWithRelations) {
  return {
    id: c.id,
    entitlementId: c.entitlementId,
    orderItemId: c.entitlement.orderItemId,
    status: c.status,
    issue: c.issue,
    createdAt: c.createdAt,
    items: c.items.map((i) => ({ id: i.id, description: i.description })),
    serviceJobs: c.serviceJobs.map((j) => ({
      id: j.id,
      status: j.status,
      diagnosis: j.diagnosis,
      resolution: j.resolution,
    })),
    history: c.history.map((h) => ({
      id: h.id,
      action: h.action,
      actorId: h.actorId,
      note: h.note,
      createdAt: h.createdAt,
    })),
  };
}

const returnInclude = { items: true, history: { orderBy: { createdAt: "asc" as const } } } as const;
const claimInclude = {
  items: true,
  serviceJobs: true,
  history: { orderBy: { createdAt: "asc" as const } },
  entitlement: true,
} as const;

async function previouslyReturnedQty(orderItemId: string): Promise<number> {
  const items = await prisma.returnItem.findMany({
    where: { orderItemId, returnRequest: { status: { notIn: ["REJECTED", "CLOSED"] } } },
    select: { quantity: true },
  });
  return items.reduce((sum, i) => sum + i.quantity, 0);
}

// ---------- Customer: returns ----------

export async function createReturnRequest(req: Request, input: CreateReturnInput) {
  const order = await loadOrderForCaller(req, input.orderId);
  if (order.status !== "DELIVERED" && order.status !== "COMPLETED") {
    throw conflict(`Returns are only accepted for DELIVERED or COMPLETED orders (order is ${order.status})`);
  }
  for (const item of input.items) {
    const orderItem = order.items.find((oi) => oi.id === item.orderItemId);
    if (!orderItem) throw unprocessable(`Order item ${item.orderItemId} does not belong to this order`);
    const prior = await previouslyReturnedQty(item.orderItemId);
    if (item.quantity > orderItem.quantity - prior) {
      throw unprocessable(`Cannot return ${item.quantity} of order item ${item.orderItemId}: only ${orderItem.quantity - prior} returnable`);
    }
  }
  // ReturnItem has no per-item reason column: the request reason carries them all.
  const reason = input.items.map((i) => i.reason).join("; ");
  const created = await prisma.returnRequest.create({
    data: {
      orderId: order.id,
      status: "REQUESTED",
      reason,
      items: {
        create: input.items.map((i) => ({
          orderItemId: i.orderItemId,
          quantity: i.quantity,
          requestedResolution: i.requestedResolution,
        })),
      },
    },
    include: returnInclude,
  });
  return serializeReturn(created);
}

export async function listOwnReturns(req: Request) {
  if (!req.userId && !guestTokenFromRequest(req)) {
    throw new ApiError(401, "UNAUTHORIZED", "Unauthenticated");
  }
  const { limit, offset } = pagination(req);
  // Ownership is enforced through the caller's orders (user id, or guest token hash).
  const guestToken = guestTokenFromRequest(req);
  const orders = await prisma.order.findMany({
    where: req.userId
      ? { customerId: req.userId }
      : guestToken
        ? { guestTokenHash: sha256(guestToken) }
        : { id: "__none__" },
    select: { id: true },
  });
  const orderIds = orders.map((o) => o.id);
  const where: Prisma.ReturnRequestWhereInput = { orderId: { in: orderIds } };
  const [total, rows] = await Promise.all([
    prisma.returnRequest.count({ where }),
    prisma.returnRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: offset,
      take: limit,
      include: returnInclude,
    }),
  ]);
  return { data: rows.map((r) => serializeReturn(r)), meta: pageMeta(total, limit, offset) };
}

export async function getOwnReturn(req: Request, returnId: string) {
  const ret = await prisma.returnRequest.findUnique({
    where: { id: returnId },
    include: { ...returnInclude, order: true },
  });
  if (!ret) throw notFound("Return request not found");
  // Ownership: the caller must own the underlying order.
  await loadOrderForCaller(req, ret.orderId);
  return serializeReturn(ret);
}

// ---------- Customer: warranty claims ----------

function ineligible(reason: string): ApiError {
  return new ApiError(422, "UNPROCESSABLE", `Warranty not eligible: ${reason}`, {
    eligible: ["false"],
    reason: [reason],
  });
}

export async function createWarrantyClaim(req: Request, input: CreateWarrantyClaimInput) {
  const orderItem = await prisma.orderItem.findUnique({
    where: { id: input.orderItemId },
    include: { order: true, entitlements: { orderBy: { createdAt: "desc" } } },
  });
  if (!orderItem) throw notFound("Order item not found");
  await loadOrderForCaller(req, orderItem.orderId);
  const entitlement = orderItem.entitlements[0];
  if (!entitlement) throw ineligible("No warranty entitlement exists for this item");
  const now = new Date();
  if (now < entitlement.startAt) throw ineligible("Warranty period has not started yet");
  if (now > entitlement.endAt) throw ineligible("Warranty period has expired");
  const claim = await prisma.$transaction(async (tx) => {
    const created = await tx.warrantyClaim.create({
      data: { entitlementId: entitlement.id, status: "OPEN", issue: input.issue },
    });
    await tx.claimItem.create({ data: { claimId: created.id, description: input.issue } });
    await tx.serviceJob.create({ data: { claimId: created.id, status: "OPEN" } });
    await tx.resolutionHistory.create({
      data: { claimId: created.id, action: "CLAIM_OPENED", actorId: req.userId ?? null, note: input.issue },
    });
    return tx.warrantyClaim.findUniqueOrThrow({ where: { id: created.id }, include: claimInclude });
  });
  return serializeClaim(claim);
}

export async function listOwnWarrantyClaims(req: Request) {
  if (!req.userId) throw new ApiError(401, "UNAUTHORIZED", "Unauthenticated");
  const { limit, offset } = pagination(req);
  const orderIds = (
    await prisma.order.findMany({ where: { customerId: req.userId }, select: { id: true } })
  ).map((o) => o.id);
  const itemIds = (
    await prisma.orderItem.findMany({ where: { orderId: { in: orderIds } }, select: { id: true } })
  ).map((i) => i.id);
  const entitlementIds = (
    await prisma.warrantyEntitlement.findMany({ where: { orderItemId: { in: itemIds } }, select: { id: true } })
  ).map((e) => e.id);
  const where: Prisma.WarrantyClaimWhereInput = { entitlementId: { in: entitlementIds } };
  const [total, rows] = await Promise.all([
    prisma.warrantyClaim.count({ where }),
    prisma.warrantyClaim.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: offset,
      take: limit,
      include: claimInclude,
    }),
  ]);
  return { data: rows.map((c) => serializeClaim(c)), meta: pageMeta(total, limit, offset) };
}

// ---------- Admin: returns ----------

export async function listAdminReturns(req: Request) {
  const { limit, offset } = pagination(req);
  const where: Prisma.ReturnRequestWhereInput = {};
  if (typeof req.query.status === "string" && (Object.values(ReturnStatus) as string[]).includes(req.query.status)) {
    where.status = req.query.status as ReturnStatus;
  }
  if (typeof req.query.orderId === "string") where.orderId = req.query.orderId;
  const [total, rows] = await Promise.all([
    prisma.returnRequest.count({ where }),
    prisma.returnRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: offset,
      take: limit,
      include: returnInclude,
    }),
  ]);
  return { data: rows.map((r) => serializeReturn(r)), meta: pageMeta(total, limit, offset) };
}

export async function getAdminReturn(returnId: string) {
  const ret = await prisma.returnRequest.findUnique({ where: { id: returnId }, include: returnInclude });
  if (!ret) throw notFound("Return request not found");
  return serializeReturn(ret);
}

async function transitionReturn(
  req: Request,
  returnId: string,
  to: string,
  action: string,
  note?: string,
) {
  const ret = await prisma.returnRequest.findUnique({ where: { id: returnId } });
  if (!ret) throw notFound("Return request not found");
  assertTransition(RETURN_TRANSITIONS, ret.status, to, "ReturnRequest");
  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.returnRequest.update({
      where: { id: ret.id },
      data: { status: to as ReturnStatus },
      include: returnInclude,
    });
    await tx.resolutionHistory.create({
      data: { returnId: ret.id, action, actorId: req.userId ?? null, note: note ?? null },
    });
    return next;
  });
  await auditLog({ actorId: req.userId, action: `aftersales.${action.toLowerCase()}`, entityType: "ReturnRequest", entityId: ret.id, diff: { from: ret.status, to }, requestId: req.requestId });
  return serializeReturn(updated);
}

export async function reviewReturn(req: Request, returnId: string) {
  return transitionReturn(req, returnId, "REVIEW", "REVIEW_STARTED");
}

export async function approveReturn(req: Request, returnId: string) {
  return transitionReturn(req, returnId, "APPROVED", "APPROVED");
}

export async function rejectReturn(req: Request, returnId: string, input: RejectReturnInput) {
  const ret = await prisma.returnRequest.findUnique({ where: { id: returnId } });
  if (!ret) throw notFound("Return request not found");
  if (ret.status !== "REQUESTED" && ret.status !== "REVIEW") {
    throw conflict(`Cannot reject a return in ${ret.status}`);
  }
  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.returnRequest.update({
      where: { id: ret.id },
      data: { status: "REJECTED" },
      include: returnInclude,
    });
    await tx.resolutionHistory.create({
      data: { returnId: ret.id, action: "REJECTED", actorId: req.userId ?? null, note: input.reason },
    });
    return next;
  });
  await auditLog({ actorId: req.userId, action: "aftersales.reject", entityType: "ReturnRequest", entityId: ret.id, diff: { from: ret.status, to: "REJECTED" }, requestId: req.requestId });
  return serializeReturn(updated);
}

export async function pickupReturn(req: Request, returnId: string) {
  const ret = await prisma.returnRequest.findUnique({
    where: { id: returnId },
    include: { order: true },
  });
  if (!ret) throw notFound("Return request not found");
  assertTransition(RETURN_TRANSITIONS, ret.status, "PICKUP", "ReturnRequest");
  const updated = await prisma.$transaction(async (tx) => {
    const job = await tx.serviceJob.create({ data: { returnId: ret.id, status: "OPEN" } });
    await tx.pickupRequest.create({
      data: {
        serviceJobId: job.id,
        addressSnapshot: (ret.order.addressSnapshot ?? {}) as Prisma.InputJsonValue,
        status: "REQUESTED",
      },
    });
    const next = await tx.returnRequest.update({
      where: { id: ret.id },
      data: { status: "PICKUP" },
      include: returnInclude,
    });
    await tx.resolutionHistory.create({
      data: { returnId: ret.id, action: "PICKUP_SCHEDULED", actorId: req.userId ?? null, note: `Service job ${job.id}` },
    });
    return next;
  });
  await auditLog({ actorId: req.userId, action: "aftersales.pickup", entityType: "ReturnRequest", entityId: ret.id, diff: { to: "PICKUP" }, requestId: req.requestId });
  return serializeReturn(updated);
}

export async function receiveReturn(req: Request, returnId: string) {
  const ret = await prisma.returnRequest.findUnique({
    where: { id: returnId },
    include: { items: { include: { orderItem: true } } },
  });
  if (!ret) throw notFound("Return request not found");
  assertTransition(RETURN_TRANSITIONS, ret.status, "RECEIVED", "ReturnRequest");
  const updated = await prisma.$transaction(async (tx) => {
    // Returned units never go straight back to AVAILABLE: quarantine first.
    for (const item of ret.items) {
      const unitId = item.orderItem.unitId;
      if (unitId) {
        const moved = await tx.$executeRaw`
          UPDATE "InventoryUnit" SET status='QUARANTINE', version=version+1
          WHERE id=${unitId} AND status IN ('DISPATCHED', 'SOLD', 'ALLOCATED', 'RESERVED')`;
        if (Number(moved) > 0) {
          await tx.stockMovement.create({
            data: { unitId, quantity: item.quantity, reason: "RETURN", fromStatus: "DISPATCHED", toStatus: "QUARANTINE", sourceType: "RETURN", sourceId: ret.id },
          });
        }
      } else {
        await tx.stockMovement.create({
          data: { quantity: item.quantity, reason: "RETURN", sourceType: "RETURN", sourceId: ret.id },
        });
      }
    }
    const next = await tx.returnRequest.update({
      where: { id: ret.id },
      data: { status: "RECEIVED" },
      include: returnInclude,
    });
    await tx.resolutionHistory.create({
      data: { returnId: ret.id, action: "RECEIVED", actorId: req.userId ?? null, note: "Items received; units quarantined" },
    });
    return next;
  });
  await auditLog({ actorId: req.userId, action: "aftersales.receive", entityType: "ReturnRequest", entityId: ret.id, diff: { to: "RECEIVED" }, requestId: req.requestId });
  return serializeReturn(updated);
}

export async function inspectReturn(req: Request, returnId: string, input: InspectReturnInput) {
  const ret = await prisma.returnRequest.findUnique({ where: { id: returnId } });
  if (!ret) throw notFound("Return request not found");
  assertTransition(RETURN_TRANSITIONS, ret.status, "INSPECTED", "ReturnRequest");
  if (input.inspectionId) {
    const inspection = await prisma.deviceInspection.findUnique({ where: { id: input.inspectionId } });
    if (!inspection) throw notFound("Device inspection not found");
  }
  const updated = await prisma.$transaction(async (tx) => {
    if (input.inspectionId) {
      await tx.returnInspection.create({
        data: { returnId: ret.id, inspectionId: input.inspectionId as string, outcome: input.outcome },
      });
    }
    const target = input.outcome === "PASS" ? "RESOLUTION_PENDING" : "INSPECTED";
    const next = await tx.returnRequest.update({
      where: { id: ret.id },
      data: { status: target as ReturnStatus },
      include: returnInclude,
    });
    await tx.resolutionHistory.create({
      data: { returnId: ret.id, action: "INSPECTED", actorId: req.userId ?? null, note: `Outcome ${input.outcome}${input.inspectionId ? ` (inspection ${input.inspectionId})` : " (no linked inspection)"}` },
    });
    return next;
  });
  await auditLog({ actorId: req.userId, action: "aftersales.inspect", entityType: "ReturnRequest", entityId: ret.id, diff: { outcome: input.outcome }, requestId: req.requestId });
  return serializeReturn(updated);
}

/** Reserve a real replacement: an AVAILABLE serialized unit of the same variant, or a quantity balance. */
async function reserveReplacement(
  tx: Tx,
  variantId: string,
  quantity: number,
  excludeUnitId?: string | null,
): Promise<{ unitId: string | null; balanceId: string | null }> {
  const variant = await tx.productVariant.findUnique({ where: { id: variantId } });
  if (!variant) throw notFound("Variant not found");
  if (variant.trackingMode === "SERIALIZED") {
    const unit = await tx.inventoryUnit.findFirst({
      where: { variantId, status: "AVAILABLE", id: excludeUnitId ? { not: excludeUnitId } : undefined },
      orderBy: { createdAt: "asc" },
    });
    if (!unit) throw conflict("No available replacement unit for this variant");
    const reserved = await tx.$executeRaw`
      UPDATE "InventoryUnit" SET status='RESERVED', version=version+1
      WHERE id=${unit.id} AND status='AVAILABLE'`;
    if (Number(reserved) === 0) throw conflict("Replacement unit was just taken");
    return { unitId: unit.id, balanceId: null };
  }
  const balances = await tx.inventoryBalance.findMany({
    where: { batch: { variantId } },
    orderBy: { id: "asc" },
  });
  for (const balance of balances) {
    const free = balance.onHand - balance.reserved - balance.allocated - balance.unavailable;
    if (free < quantity) continue;
    const updated = await tx.$executeRaw`
      UPDATE "InventoryBalance" SET reserved=reserved+${quantity}, version=version+1
      WHERE id=${balance.id} AND ("onHand"-reserved-allocated-unavailable)>=${quantity}`;
    if (Number(updated) === 0) continue;
    return { unitId: null, balanceId: balance.id };
  }
  throw conflict("Insufficient stock for a replacement");
}

export async function resolveReturn(req: Request, returnId: string, input: ResolveReturnInput) {
  const ret = await prisma.returnRequest.findUnique({
    where: { id: returnId },
    include: { items: { include: { orderItem: true } }, order: true },
  });
  if (!ret) throw notFound("Return request not found");
  assertTransition(RETURN_TRANSITIONS, ret.status, input.resolution === "REFUND" ? "REFUNDED" : input.resolution === "REPLACEMENT" ? "REPLACED" : "REPAIRED", "ReturnRequest");
  const targetStatus = input.resolution === "REFUND" ? "REFUNDED" : input.resolution === "REPLACEMENT" ? "REPLACED" : "REPAIRED";
  const updated = await prisma.$transaction(async (tx) => {
    if (input.resolution === "REFUND") {
      const payment = await tx.payment.findFirst({
        where: { orderId: ret.orderId },
        orderBy: { createdAt: "desc" },
      });
      if (!payment) throw notFound("No payment found for this order");
      const refundItems = ret.items.map((item) => ({
        orderItemId: item.orderItemId,
        qty: item.quantity,
        amountMinor: Number((item.orderItem.lineTotalMinor * BigInt(item.quantity)) / BigInt(item.orderItem.quantity)),
      }));
      const refund = await validateAndCreateRefund(tx, payment.id, refundItems, `Return ${ret.id}: ${ret.reason}`);
      // A return resolution is a manual finance action, so the refund completes here.
      await approveAndCompleteRefund(tx, refund.id, { manualRefund: true }, req.userId ?? null);
    } else if (input.resolution === "REPLACEMENT") {
      const job = await tx.serviceJob.create({ data: { returnId: ret.id, status: "OPEN" } });
      for (const item of ret.items) {
        const reserved = await reserveReplacement(tx, item.orderItem.variantId, item.quantity, item.orderItem.unitId);
        await tx.replacementAllocation.create({
          data: { serviceJobId: job.id, unitId: reserved.unitId, balanceId: reserved.balanceId, quantity: item.quantity },
        });
      }
    } else {
      await tx.serviceJob.create({ data: { returnId: ret.id, status: "OPEN" } });
    }
    const next = await tx.returnRequest.update({
      where: { id: ret.id },
      data: { status: targetStatus as ReturnStatus },
      include: returnInclude,
    });
    await tx.resolutionHistory.create({
      data: { returnId: ret.id, action: `RESOLVED_${input.resolution}`, actorId: req.userId ?? null, note: input.note ?? null },
    });
    return next;
  });
  await auditLog({ actorId: req.userId, action: "aftersales.resolve", entityType: "ReturnRequest", entityId: ret.id, diff: { resolution: input.resolution, to: targetStatus }, requestId: req.requestId });
  return serializeReturn(updated);
}

export async function closeReturn(req: Request, returnId: string) {
  const ret = await prisma.returnRequest.findUnique({ where: { id: returnId } });
  if (!ret) throw notFound("Return request not found");
  if (!["REFUNDED", "REPLACED", "REPAIRED", "REJECTED"].includes(ret.status)) {
    throw conflict(`Cannot close a return in ${ret.status}`);
  }
  return transitionReturn(req, returnId, "CLOSED", "CLOSED");
}

// ---------- Admin: warranty claims ----------

export async function listAdminWarrantyClaims(req: Request) {
  const { limit, offset } = pagination(req);
  const where: Prisma.WarrantyClaimWhereInput = {};
  if (typeof req.query.status === "string" && (Object.values(WarrantyClaimStatus) as string[]).includes(req.query.status)) {
    where.status = req.query.status as WarrantyClaimStatus;
  }
  const [total, rows] = await Promise.all([
    prisma.warrantyClaim.count({ where }),
    prisma.warrantyClaim.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: offset,
      take: limit,
      include: claimInclude,
    }),
  ]);
  return { data: rows.map((c) => serializeClaim(c)), meta: pageMeta(total, limit, offset) };
}

export async function getAdminWarrantyClaim(claimId: string) {
  const claim = await prisma.warrantyClaim.findUnique({ where: { id: claimId }, include: claimInclude });
  if (!claim) throw notFound("Warranty claim not found");
  return serializeClaim(claim);
}

/** A service job by its own id, with the claim / return it belongs to.
 * The /admin/service-jobs/:id page needs this: its Diagnose / Complete
 * actions address the JOB id, so the detail view must load by the same id
 * (it previously loaded /admin/warranty-claims/:id and 404d for any job). */
export async function getServiceJob(jobId: string) {
  const job = await prisma.serviceJob.findUnique({
    where: { id: jobId },
    include: { claim: { select: { id: true, status: true, issue: true } } },
  });
  if (!job) throw notFound("Service job not found");
  // returnId has no Prisma relation on ServiceJob — load the return separately.
  const ret = job.returnId
    ? await prisma.returnRequest.findUnique({ where: { id: job.returnId }, select: { id: true, status: true } })
    : null;
  return {
    id: job.id,
    claimId: job.claimId,
    returnId: job.returnId,
    status: job.status,
    diagnosis: job.diagnosis,
    resolution: job.resolution,
    assignedToId: job.assignedToId,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    claim: job.claim,
    return: ret,
  };
}

async function transitionClaim(
  req: Request,
  claimId: string,
  to: string,
  action: string,
  note?: string,
) {
  const claim = await prisma.warrantyClaim.findUnique({ where: { id: claimId } });
  if (!claim) throw notFound("Warranty claim not found");
  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.warrantyClaim.update({
      where: { id: claim.id },
      data: { status: to as WarrantyClaimStatus },
      include: claimInclude,
    });
    await tx.resolutionHistory.create({
      data: { claimId: claim.id, action, actorId: req.userId ?? null, note: note ?? null },
    });
    return next;
  });
  await auditLog({ actorId: req.userId, action: `aftersales.${action.toLowerCase()}`, entityType: "WarrantyClaim", entityId: claim.id, diff: { from: claim.status, to }, requestId: req.requestId });
  return serializeClaim(updated);
}

export async function reviewClaim(req: Request, claimId: string) {
  const claim = await prisma.warrantyClaim.findUnique({ where: { id: claimId } });
  if (!claim) throw notFound("Warranty claim not found");
  if (claim.status !== "OPEN") throw conflict(`Cannot review a claim in ${claim.status}`);
  return transitionClaim(req, claimId, "ELIGIBILITY_REVIEW", "ELIGIBILITY_REVIEW");
}

export async function approveClaim(req: Request, claimId: string) {
  const claim = await prisma.warrantyClaim.findUnique({ where: { id: claimId } });
  if (!claim) throw notFound("Warranty claim not found");
  if (claim.status !== "ELIGIBILITY_REVIEW") throw conflict(`Cannot approve a claim in ${claim.status}`);
  return transitionClaim(req, claimId, "APPROVED", "APPROVED");
}

export async function rejectClaim(req: Request, claimId: string, input: RejectReturnInput) {
  const claim = await prisma.warrantyClaim.findUnique({ where: { id: claimId } });
  if (!claim) throw notFound("Warranty claim not found");
  if (claim.status !== "OPEN" && claim.status !== "ELIGIBILITY_REVIEW") {
    throw conflict(`Cannot reject a claim in ${claim.status}`);
  }
  return transitionClaim(req, claimId, "REJECTED", "REJECTED", input.reason);
}

export async function resolveClaim(req: Request, claimId: string, input: ResolveClaimInput) {
  const claim = await prisma.warrantyClaim.findUnique({
    where: { id: claimId },
    include: { entitlement: { include: { orderItem: { include: { order: true } } } }, serviceJobs: true },
  });
  if (!claim) throw notFound("Warranty claim not found");
  if (!["APPROVED", "ELIGIBILITY_REVIEW", "OPEN"].includes(claim.status)) {
    throw conflict(`Cannot resolve a claim in ${claim.status}`);
  }
  const orderItem = claim.entitlement.orderItem;
  const updated = await prisma.$transaction(async (tx) => {
    if (input.resolution === "REFUND") {
      const payment = await tx.payment.findFirst({
        where: { orderId: orderItem.orderId },
        orderBy: { createdAt: "desc" },
      });
      if (!payment) throw notFound("No payment found for this order");
      const amountMinor = Number(orderItem.lineTotalMinor);
      const refund = await validateAndCreateRefund(
        tx,
        payment.id,
        [{ orderItemId: orderItem.id, qty: orderItem.quantity, amountMinor }],
        `Warranty claim ${claim.id}: ${claim.issue}`,
      );
      await approveAndCompleteRefund(tx, refund.id, { manualRefund: true }, req.userId ?? null);
    } else if (input.resolution === "REPLACEMENT") {
      const job =
        claim.serviceJobs[0] ??
        (await tx.serviceJob.create({ data: { claimId: claim.id, status: "OPEN" } }));
      const reserved = await reserveReplacement(tx, orderItem.variantId, orderItem.quantity, orderItem.unitId);
      await tx.replacementAllocation.create({
        data: { serviceJobId: job.id, unitId: reserved.unitId, balanceId: reserved.balanceId, quantity: orderItem.quantity },
      });
    } else {
      const job =
        claim.serviceJobs[0] ??
        (await tx.serviceJob.create({ data: { claimId: claim.id, status: "OPEN" } }));
      await tx.serviceJob.update({ where: { id: job.id }, data: { status: "IN_PROGRESS" } });
    }
    const next = await tx.warrantyClaim.update({
      where: { id: claim.id },
      data: { status: "RESOLVED" },
      include: claimInclude,
    });
    await tx.resolutionHistory.create({
      data: { claimId: claim.id, action: `RESOLVED_${input.resolution}`, actorId: req.userId ?? null, note: input.note ?? null },
    });
    return next;
  });
  await auditLog({ actorId: req.userId, action: "aftersales.claim.resolve", entityType: "WarrantyClaim", entityId: claim.id, diff: { resolution: input.resolution }, requestId: req.requestId });
  return serializeClaim(updated);
}

// ---------- Admin: warranty policies ----------

export async function listWarrantyPolicies(req: Request) {
  const { limit, offset } = pagination(req);
  const [total, rows] = await Promise.all([
    prisma.warrantyPolicy.count(),
    prisma.warrantyPolicy.findMany({
      orderBy: { createdAt: "desc" },
      skip: offset,
      take: limit,
      include: { versions: { orderBy: { version: "asc" } } },
    }),
  ]);
  return { data: rows, meta: pageMeta(total, limit, offset) };
}

export async function createWarrantyPolicy(input: CreateWarrantyPolicyInput) {
  const policy = await prisma.warrantyPolicy.create({
    data: {
      name: input.name,
      description: input.description ?? null,
      versions: {
        create: (input.versions ?? []).map((v, i) => ({
          version: i + 1,
          durationDays: v.durationDays,
          coverage: (v.coverage ?? {}) as Prisma.InputJsonValue,
          exclusions: (v.exclusions ?? {}) as Prisma.InputJsonValue,
        })),
      },
    },
    include: { versions: true },
  });
  return policy;
}

export async function createWarrantyPolicyVersion(policyId: string, input: WarrantyPolicyVersionInput) {
  const policy = await prisma.warrantyPolicy.findUnique({
    where: { id: policyId },
    include: { versions: { orderBy: { version: "desc" }, take: 1 } },
  });
  if (!policy) throw notFound("Warranty policy not found");
  const nextVersion = (policy.versions[0]?.version ?? 0) + 1;
  return prisma.warrantyPolicyVersion.create({
    data: {
      policyId,
      version: nextVersion,
      durationDays: input.durationDays,
      coverage: (input.coverage ?? {}) as Prisma.InputJsonValue,
      exclusions: (input.exclusions ?? {}) as Prisma.InputJsonValue,
    },
  });
}

// ---------- Admin: service jobs ----------

export async function diagnoseServiceJob(req: Request, jobId: string, input: DiagnoseJobInput) {
  const job = await prisma.serviceJob.findUnique({ where: { id: jobId } });
  if (!job) throw notFound("Service job not found");
  if (job.status !== "OPEN") throw conflict(`Cannot diagnose a service job in ${job.status}`);
  const updated = await prisma.serviceJob.update({
    where: { id: job.id },
    data: { status: "DIAGNOSED", diagnosis: input.diagnosis, assignedToId: input.assignedToId ?? job.assignedToId },
  });
  await auditLog({ actorId: req.userId, action: "aftersales.job.diagnose", entityType: "ServiceJob", entityId: job.id, diff: { to: "DIAGNOSED" }, requestId: req.requestId });
  return updated;
}

export async function completeServiceJob(req: Request, jobId: string, input: CompleteJobInput) {
  const job = await prisma.serviceJob.findUnique({ where: { id: jobId } });
  if (!job) throw notFound("Service job not found");
  if (job.status !== "DIAGNOSED" && job.status !== "IN_PROGRESS") {
    throw conflict(`Cannot complete a service job in ${job.status}`);
  }
  const updated = await prisma.serviceJob.update({
    where: { id: job.id },
    data: { status: "COMPLETED", resolution: input.resolution ?? job.resolution },
  });
  await auditLog({ actorId: req.userId, action: "aftersales.job.complete", entityType: "ServiceJob", entityId: job.id, diff: { to: "COMPLETED" }, requestId: req.requestId });
  return updated;
}

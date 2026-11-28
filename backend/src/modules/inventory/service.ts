import { Prisma } from "@prisma/client";
import type { MovementReason } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { auditLog } from "../../lib/audit";
import { conflict, notFound, unprocessable } from "../../lib/http";
import { UNIT_TRANSITIONS, assertTransition } from "../../lib/stateMachines";
import { isValidImei, normalizeIdentifier } from "../../lib/imei";
import type {
  CreateAdjustmentInput,
  CreateBatchInput,
  CreateBinInput,
  CreateCountInput,
  CreateTransferInput,
  CreateUnitInput,
  CreateWarehouseInput,
  UpdateUnitInput,
  UpdateUnitStatusInput,
  UpdateWarehouseInput,
} from "./schemas";

type Tx = Prisma.TransactionClient;

async function audit(
  actorId: string | null,
  action: string,
  entityType: string,
  entityId: string,
  diff?: Record<string, unknown>,
  requestId?: string,
): Promise<void> {
  await auditLog({ actorId, action, entityType, entityId, diff, requestId });
}

export function availableOf(balance: { onHand: number; reserved: number; allocated: number; unavailable: number }): number {
  return Math.max(0, balance.onHand - balance.reserved - balance.allocated - balance.unavailable);
}

/** Movement reason implied by a unit status change (body `reason` is stored as the note). */
function movementReasonForStatus(toStatus: string): MovementReason {
  switch (toStatus) {
    case "DAMAGED":
      return "DAMAGE";
    case "QUARANTINE":
      return "QC_HOLD";
    case "REPAIR":
      return "REPAIR";
    case "SUPPLIER_RETURNED":
      return "RETURN";
    default:
      return "ADJUSTMENT";
  }
}

// ---------- Units ----------

export interface UnitFilters {
  status?: string;
  warehouseId?: string;
  variantId?: string;
}

export async function listUnits(filters: UnitFilters, limit: number, offset: number) {
  const where: Prisma.InventoryUnitWhereInput = {
    ...(filters.status ? { status: filters.status as Prisma.InventoryUnitWhereInput["status"] } : {}),
    ...(filters.warehouseId ? { warehouseId: filters.warehouseId } : {}),
    ...(filters.variantId ? { variantId: filters.variantId } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.inventoryUnit.count({ where }),
    prisma.inventoryUnit.findMany({
      where,
      include: {
        variant: { include: { model: { select: { name: true, slug: true } } } },
        condition: true,
        warehouse: { select: { id: true, code: true, name: true } },
        bin: { select: { id: true, code: true } },
        identifiers: true,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function createUnit(input: CreateUnitInput, actorId: string | null, requestId?: string) {
  const variant = await prisma.productVariant.findUnique({ where: { id: input.variantId } });
  if (!variant) throw notFound("Variant not found");
  if (variant.trackingMode !== "SERIALIZED") {
    throw unprocessable("Inventory units can only be created for SERIALIZED variants");
  }
  const [condition, warehouse] = await Promise.all([
    prisma.conditionDefinition.findUnique({ where: { id: input.conditionId } }),
    prisma.warehouse.findUnique({ where: { id: input.warehouseId } }),
  ]);
  if (!condition) throw notFound("Condition not found");
  if (!warehouse) throw notFound("Warehouse not found");
  if (input.binId) {
    const bin = await prisma.bin.findUnique({ where: { id: input.binId } });
    if (!bin || bin.warehouseId !== input.warehouseId) throw notFound("Bin not found in this warehouse");
  }
  const identifiers = input.identifiers ?? [];
  for (const ident of identifiers) {
    if (ident.type.toUpperCase() === "IMEI" && !isValidImei(ident.value)) {
      throw unprocessable(`Invalid IMEI: ${ident.value}`);
    }
  }
  const created = await prisma.$transaction(async (tx) => {
    const existing = await tx.inventoryUnit.findUnique({ where: { internalCode: input.internalCode } });
    if (existing) throw conflict(`internalCode already exists: ${input.internalCode}`);
    for (const ident of identifiers) {
      const normalized = normalizeIdentifier(ident.value);
      // findFirst (not findUnique): the compound-unique input type requires a
      // non-null issuer, but issuer is nullable in the schema.
      const dup = await tx.productIdentifier.findFirst({
        where: {
          type: ident.type.toUpperCase(),
          issuer: ident.issuer ?? null,
          normalizedValue: normalized,
        },
      });
      if (dup) throw conflict(`Identifier already exists: ${ident.type} ${ident.value}`);
    }
    const unit = await tx.inventoryUnit.create({
      data: {
        variantId: input.variantId,
        internalCode: input.internalCode,
        conditionId: input.conditionId,
        warehouseId: input.warehouseId,
        binId: input.binId ?? null,
        status: "RECEIVED",
        receivedCost: input.receivedCost,
        currency: input.currency ?? "BDT",
      },
    });
    if (identifiers.length > 0) {
      await tx.productIdentifier.createMany({
        data: identifiers.map((ident) => ({
          unitId: unit.id,
          type: ident.type.toUpperCase(),
          issuer: ident.issuer ?? null,
          value: ident.value,
          normalizedValue: normalizeIdentifier(ident.value),
        })),
      });
    }
    await tx.stockMovement.create({
      data: {
        unitId: unit.id,
        warehouseId: input.warehouseId,
        quantity: 1,
        reason: "RECEIPT",
        toStatus: "RECEIVED",
        sourceType: "MANUAL_CREATE",
        actorId,
      },
    });
    return unit;
  });
  await audit(actorId, "inventory.unit.create", "InventoryUnit", created.id, {
    internalCode: created.internalCode,
  }, requestId);
  return created;
}

const unitDetailInclude = {
  variant: { include: { model: { include: { brand: true, category: true } } } },
  condition: true,
  warehouse: true,
  bin: true,
  identifiers: true,
  attributeValues: true,
  movements: { orderBy: { createdAt: "desc" }, take: 50 },
  inspections: { include: { template: { select: { name: true, version: true } } }, orderBy: { createdAt: "desc" } },
  repairJobs: { orderBy: { createdAt: "desc" } },
  listings: { include: { condition: { select: { code: true, label: true } } } },
  reservations: { orderBy: { createdAt: "desc" }, take: 20 },
  orderItems: { select: { id: true, orderId: true, quantity: true } },
} satisfies Prisma.InventoryUnitInclude;

export async function getUnitDetail(id: string) {
  const unit = await prisma.inventoryUnit.findUnique({ where: { id }, include: unitDetailInclude });
  if (!unit) throw notFound("Unit not found");
  return unit;
}

export async function updateUnit(
  id: string,
  input: UpdateUnitInput,
  actorId: string | null,
  requestId?: string,
  expectedVersion?: number,
) {
  const updated = await prisma.$transaction(async (tx) => {
    const unit = await tx.inventoryUnit.findUnique({ where: { id } });
    if (!unit) throw notFound("Unit not found");
    if (expectedVersion !== undefined && unit.version !== expectedVersion) {
      throw conflict(`Unit version mismatch: expected ${unit.version}`);
    }
    if (input.conditionId !== undefined) {
      const condition = await tx.conditionDefinition.findUnique({ where: { id: input.conditionId } });
      if (!condition) throw notFound("Condition not found");
    }
    if (input.binId !== undefined && input.binId !== null) {
      const bin = await tx.bin.findUnique({ where: { id: input.binId } });
      if (!bin || bin.warehouseId !== unit.warehouseId) throw notFound("Bin not found in this warehouse");
    }
    // Warehouse moves stay on the transfer flow: a PATCH must never silently
    // relocate a unit between warehouses without a movement record.
    return tx.inventoryUnit.update({
      where: { id },
      data: {
        ...(input.internalCode !== undefined ? { internalCode: input.internalCode } : {}),
        ...(input.conditionId !== undefined ? { conditionId: input.conditionId } : {}),
        ...(input.binId !== undefined ? { binId: input.binId } : {}),
        version: { increment: 1 },
      },
    });
  });
  await audit(actorId, "inventory.unit.update", "InventoryUnit", id, {
    internalCode: updated.internalCode,
  }, requestId);
  return updated;
}

export async function updateUnitStatus(
  id: string,
  input: UpdateUnitStatusInput,
  actorId: string | null,
  requestId?: string,
) {
  const updated = await prisma.$transaction(async (tx) => {
    const unit = await tx.inventoryUnit.findUnique({ where: { id } });
    if (!unit) throw notFound("Unit not found");
    assertTransition(UNIT_TRANSITIONS, unit.status, input.toStatus, "InventoryUnit");
    const row = await tx.inventoryUnit.update({
      where: { id },
      data: { status: input.toStatus, version: { increment: 1 } },
    });
    await tx.stockMovement.create({
      data: {
        unitId: id,
        warehouseId: unit.warehouseId,
        quantity: 1,
        reason: movementReasonForStatus(input.toStatus),
        fromStatus: unit.status,
        toStatus: input.toStatus,
        sourceType: "MANUAL_STATUS",
        actorId,
        note: input.reason,
      },
    });
    return row;
  });
  await audit(actorId, "inventory.unit.status", "InventoryUnit", id, {
    toStatus: input.toStatus,
    reason: input.reason,
  }, requestId);
  return updated;
}

// ---------- Batches / balances / movements ----------

export async function listBatches(limit: number, offset: number) {
  const [total, rows] = await Promise.all([
    prisma.stockBatch.count(),
    prisma.stockBatch.findMany({
      include: {
        variant: { include: { model: { select: { name: true, slug: true } } } },
        condition: true,
        balances: true,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function createBatch(input: CreateBatchInput, actorId: string | null, requestId?: string) {
  const variant = await prisma.productVariant.findUnique({ where: { id: input.variantId } });
  if (!variant) throw notFound("Variant not found");
  if (variant.trackingMode !== "QUANTITY") {
    throw unprocessable("Stock batches can only be created for QUANTITY variants");
  }
  const condition = await prisma.conditionDefinition.findUnique({ where: { id: input.conditionId } });
  if (!condition) throw notFound("Condition not found");
  const created = await prisma.stockBatch.create({
    data: {
      variantId: input.variantId,
      conditionId: input.conditionId,
      batchCode: input.batchCode,
      unitCost: input.unitCost,
      currency: input.currency ?? "BDT",
      receiptLineId: input.receiptLineId ?? null,
    },
  });
  await audit(actorId, "inventory.batch.create", "StockBatch", created.id, { batchCode: created.batchCode }, requestId);
  return created;
}

export async function listBalances(warehouseId?: string, batchId?: string) {
  const rows = await prisma.inventoryBalance.findMany({
    where: {
      ...(warehouseId ? { warehouseId } : {}),
      ...(batchId ? { batchId } : {}),
    },
    include: {
      batch: { include: { variant: { include: { model: { select: { name: true, slug: true } } } }, condition: true } },
      warehouse: { select: { id: true, code: true, name: true } },
      bin: { select: { id: true, code: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
  return rows.map((b) => ({ ...b, available: availableOf(b) }));
}

export interface MovementFilters {
  unitId?: string;
  batchId?: string;
  warehouseId?: string;
  reason?: string;
}

export async function listMovements(filters: MovementFilters, limit: number, offset: number) {
  const where: Prisma.StockMovementWhereInput = {
    ...(filters.unitId ? { unitId: filters.unitId } : {}),
    ...(filters.batchId ? { batchId: filters.batchId } : {}),
    ...(filters.warehouseId ? { warehouseId: filters.warehouseId } : {}),
    ...(filters.reason ? { reason: filters.reason as MovementReason } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.stockMovement.count({ where }),
    prisma.stockMovement.findMany({
      where,
      include: {
        unit: { select: { id: true, internalCode: true } },
        batch: { select: { id: true, batchCode: true } },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

// ---------- Reservations ----------

export async function listReservations(status: string | undefined, limit: number, offset: number) {
  const where: Prisma.StockReservationWhereInput = status
    ? { status: status as Prisma.StockReservationWhereInput["status"] }
    : {};
  const [total, rows] = await Promise.all([
    prisma.stockReservation.count({ where }),
    prisma.stockReservation.findMany({
      where,
      include: {
        unit: { select: { id: true, internalCode: true, status: true } },
        balance: { include: { batch: { select: { id: true, batchCode: true } } } },
        order: { select: { id: true, number: true } },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function releaseReservation(id: string, actorId: string | null, requestId?: string) {
  const released = await prisma.$transaction(async (tx) => {
    const reservation = await tx.stockReservation.findUnique({ where: { id } });
    if (!reservation) throw notFound("Reservation not found");
    if (reservation.status !== "ACTIVE") {
      throw conflict(`Only ACTIVE reservations can be released (current: ${reservation.status})`);
    }
    if (reservation.unitId) {
      const unit = await tx.inventoryUnit.findUnique({ where: { id: reservation.unitId } });
      if (unit && unit.status === "RESERVED") {
        assertTransition(UNIT_TRANSITIONS, unit.status, "AVAILABLE", "InventoryUnit");
        await tx.inventoryUnit.update({ where: { id: unit.id }, data: { status: "AVAILABLE" } });
      }
      await tx.stockMovement.create({
        data: {
          unitId: reservation.unitId,
          quantity: reservation.quantity,
          reason: "RESERVATION",
          fromStatus: "RESERVED",
          toStatus: "AVAILABLE",
          sourceType: "RESERVATION_RELEASE",
          sourceId: reservation.id,
          actorId,
        },
      });
    }
    if (reservation.balanceId) {
      const balance = await tx.inventoryBalance.findUnique({ where: { id: reservation.balanceId } });
      if (!balance) throw notFound("Reservation balance not found");
      const reserved = balance.reserved - reservation.quantity;
      if (reserved < 0) throw conflict("Reservation quantity exceeds balance reserved quantity");
      await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: { reserved, version: { increment: 1 } },
      });
      await tx.stockMovement.create({
        data: {
          batchId: balance.batchId,
          warehouseId: balance.warehouseId,
          quantity: reservation.quantity,
          reason: "RESERVATION",
          sourceType: "RESERVATION_RELEASE",
          sourceId: reservation.id,
          actorId,
        },
      });
    }
    return tx.stockReservation.update({ where: { id }, data: { status: "RELEASED" } });
  });
  await audit(actorId, "inventory.reservation.release", "StockReservation", id, { status: "RELEASED" }, requestId);
  return released;
}

// ---------- Counts ----------

export async function listCounts(status: string | undefined, limit: number, offset: number) {
  const where: Prisma.StockCountWhereInput = status ? { status: status as never } : {};
  const [total, rows] = await Promise.all([
    prisma.stockCount.count({ where }),
    prisma.stockCount.findMany({
      where,
      include: { lines: true },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getCountDetail(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound("Count not found");
  const row = await prisma.stockCount.findUnique({
    where: { id },
    include: { lines: true },
  });
  if (!row) throw notFound("Count not found");
  return row;
}

// ---------- Adjustments ----------

export async function listAdjustments(status: string | undefined, limit: number, offset: number) {
  const where: Prisma.StockAdjustmentWhereInput = status ? { status: status as never } : {};
  const [total, rows] = await Promise.all([
    prisma.stockAdjustment.count({ where }),
    prisma.stockAdjustment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getAdjustmentDetail(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound("Adjustment not found");
  const row = await prisma.stockAdjustment.findUnique({
    where: { id },
  });
  if (!row) throw notFound("Adjustment not found");
  return row;
}

// ---------- Transfers ----------

export async function listTransfers(status: string | undefined, limit: number, offset: number) {
  const where: Prisma.TransferWhereInput = status ? { status: status as never } : {};
  const [total, rows] = await Promise.all([
    prisma.transfer.count({ where }),
    prisma.transfer.findMany({
      where,
      include: {
        lines: true,
        sourceWarehouse: { select: { id: true, code: true, name: true } },
        destinationWarehouse: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getTransferDetail(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound("Transfer not found");
  const row = await prisma.transfer.findUnique({
    where: { id },
    include: {
      lines: true,
      sourceWarehouse: { select: { id: true, code: true, name: true } },
      destinationWarehouse: { select: { id: true, code: true, name: true } },
    },
  });
  if (!row) throw notFound("Transfer not found");
  return row;
}

async function systemQtyForLine(
  tx: Tx,
  warehouseId: string,
  line: { unitId?: string; batchId?: string },
): Promise<number> {
  if (line.unitId) {
    const unit = await tx.inventoryUnit.findUnique({ where: { id: line.unitId } });
    if (!unit) throw notFound("Count line unit not found");
    return unit.warehouseId === warehouseId ? 1 : 0;
  }
  const balances = await tx.inventoryBalance.findMany({
    where: { batchId: line.batchId, warehouseId },
    select: { onHand: true },
  });
  return balances.reduce((a, b) => a + b.onHand, 0);
}

export async function createCount(input: CreateCountInput, actorId: string | null, requestId?: string) {
  const warehouse = await prisma.warehouse.findUnique({ where: { id: input.warehouseId } });
  if (!warehouse) throw notFound("Warehouse not found");
  const created = await prisma.$transaction(async (tx) => {
    const count = await tx.stockCount.create({
      data: { warehouseId: input.warehouseId, status: "DRAFT", createdById: actorId },
    });
    for (const line of input.lines) {
      const systemQty = await systemQtyForLine(tx, input.warehouseId, line);
      await tx.stockCountLine.create({
        data: {
          countId: count.id,
          unitId: line.unitId ?? null,
          batchId: line.batchId ?? null,
          systemQty,
          countedQty: line.countedQty,
        },
      });
    }
    return tx.stockCount.findUniqueOrThrow({ where: { id: count.id }, include: { lines: true } });
  });
  await audit(actorId, "inventory.count.create", "StockCount", created.id, {
    warehouseId: input.warehouseId,
  }, requestId);
  return created;
}

export async function completeCount(id: string, actorId: string | null, requestId?: string) {
  const completed = await prisma.$transaction(async (tx) => {
    const count = await tx.stockCount.findUnique({ where: { id }, include: { lines: true } });
    if (!count) throw notFound("Stock count not found");
    if (count.status !== "DRAFT" && count.status !== "IN_PROGRESS") {
      throw conflict(`Only DRAFT or IN_PROGRESS counts can be completed (current: ${count.status})`);
    }
    for (const line of count.lines) {
      const systemQty = await systemQtyForLine(tx, count.warehouseId, {
        unitId: line.unitId ?? undefined,
        batchId: line.batchId ?? undefined,
      });
      await tx.stockCountLine.update({ where: { id: line.id }, data: { systemQty } });
    }
    return tx.stockCount.update({
      where: { id },
      data: { status: "COMPLETED" },
      include: { lines: true },
    });
  });
  await audit(actorId, "inventory.count.complete", "StockCount", id, { status: "COMPLETED" }, requestId);
  return completed;
}

export async function approveCount(id: string, actorId: string | null, requestId?: string) {
  const approved = await prisma.$transaction(async (tx) => {
    const count = await tx.stockCount.findUnique({ where: { id }, include: { lines: true } });
    if (!count) throw notFound("Stock count not found");
    if (count.status !== "COMPLETED") {
      throw conflict(`Only COMPLETED counts can be approved (current: ${count.status})`);
    }
    for (const line of count.lines) {
      const diff = line.countedQty - line.systemQty;
      if (diff === 0) continue;
      await tx.stockAdjustment.create({
        data: {
          unitId: line.unitId,
          batchId: line.batchId,
          warehouseId: count.warehouseId,
          quantityDelta: diff,
          reason: `Stock count ${count.id} approved`,
          status: "APPROVED",
          requestedById: count.createdById,
          approvedById: actorId,
        },
      });
      await tx.stockMovement.create({
        data: {
          unitId: line.unitId,
          batchId: line.batchId,
          warehouseId: count.warehouseId,
          quantity: diff,
          reason: "COUNT",
          sourceType: "STOCK_COUNT",
          sourceId: count.id,
          actorId,
        },
      });
    }
    return tx.stockCount.update({
      where: { id },
      data: { status: "APPROVED", approvedById: actorId },
      include: { lines: true },
    });
  });
  await audit(actorId, "inventory.count.approve", "StockCount", id, { status: "APPROVED" }, requestId);
  return approved;
}

// ---------- Adjustments ----------

export async function createAdjustment(input: CreateAdjustmentInput, actorId: string | null, requestId?: string) {
  const warehouse = await prisma.warehouse.findUnique({ where: { id: input.warehouseId } });
  if (!warehouse) throw notFound("Warehouse not found");
  if (input.unitId) {
    const unit = await prisma.inventoryUnit.findUnique({ where: { id: input.unitId } });
    if (!unit) throw notFound("Unit not found");
  }
  if (input.batchId) {
    const batch = await prisma.stockBatch.findUnique({ where: { id: input.batchId } });
    if (!batch) throw notFound("Batch not found");
  }
  const created = await prisma.stockAdjustment.create({
    data: {
      unitId: input.unitId ?? null,
      batchId: input.batchId ?? null,
      warehouseId: input.warehouseId,
      quantityDelta: input.quantityDelta,
      reason: input.reason,
      evidenceIds: input.evidenceIds
        ? (input.evidenceIds as unknown as Prisma.InputJsonValue)
        : undefined,
      status: "REQUESTED",
      requestedById: actorId,
    },
  });
  await audit(actorId, "inventory.adjustment.create", "StockAdjustment", created.id, {
    quantityDelta: String(input.quantityDelta),
  }, requestId);
  return created;
}

export async function approveAdjustment(id: string, actorId: string | null, requestId?: string) {
  const approved = await prisma.$transaction(async (tx) => {
    const adjustment = await tx.stockAdjustment.findUnique({ where: { id } });
    if (!adjustment) throw notFound("Adjustment not found");
    if (adjustment.status !== "REQUESTED") {
      throw conflict(`Only REQUESTED adjustments can be approved (current: ${adjustment.status})`);
    }
    if (adjustment.unitId) {
      const unit = await tx.inventoryUnit.findUnique({ where: { id: adjustment.unitId } });
      if (!unit) throw notFound("Unit not found");
      if (adjustment.quantityDelta < 0) {
        // Negative unit adjustment writes the unit off as damaged.
        assertTransition(UNIT_TRANSITIONS, unit.status, "DAMAGED", "InventoryUnit");
        await tx.inventoryUnit.update({ where: { id: unit.id }, data: { status: "DAMAGED" } });
      }
      await tx.stockMovement.create({
        data: {
          unitId: unit.id,
          warehouseId: adjustment.warehouseId,
          quantity: adjustment.quantityDelta,
          reason: "ADJUSTMENT",
          fromStatus: unit.status,
          toStatus: adjustment.quantityDelta < 0 ? "DAMAGED" : unit.status,
          sourceType: "STOCK_ADJUSTMENT",
          sourceId: adjustment.id,
          actorId,
          note: adjustment.reason,
        },
      });
    } else if (adjustment.batchId) {
      const balance = await tx.inventoryBalance.findFirst({
        where: { batchId: adjustment.batchId, warehouseId: adjustment.warehouseId, binId: null },
      });
      if (!balance && adjustment.quantityDelta < 0) {
        throw conflict("No balance exists to decrement for this batch in this warehouse");
      }
      const newOnHand = (balance?.onHand ?? 0) + adjustment.quantityDelta;
      if (newOnHand < 0) throw conflict("Adjustment would drive on-hand stock negative");
      if (balance) {
        await tx.inventoryBalance.update({
          where: { id: balance.id },
          data: { onHand: newOnHand, version: { increment: 1 } },
        });
      } else {
        await tx.inventoryBalance.create({
          data: { batchId: adjustment.batchId, warehouseId: adjustment.warehouseId, onHand: newOnHand },
        });
      }
      await tx.stockMovement.create({
        data: {
          batchId: adjustment.batchId,
          warehouseId: adjustment.warehouseId,
          quantity: adjustment.quantityDelta,
          reason: "ADJUSTMENT",
          sourceType: "STOCK_ADJUSTMENT",
          sourceId: adjustment.id,
          actorId,
          note: adjustment.reason,
        },
      });
    }
    return tx.stockAdjustment.update({
      where: { id },
      data: { status: "POSTED", approvedById: actorId, version: { increment: 1 } },
    });
  });
  await audit(actorId, "inventory.adjustment.approve", "StockAdjustment", id, { status: "POSTED" }, requestId);
  return approved;
}

export async function rejectAdjustment(id: string, reason: string | undefined, actorId: string | null, requestId?: string) {
  const adjustment = await prisma.stockAdjustment.findUnique({ where: { id } });
  if (!adjustment) throw notFound("Adjustment not found");
  if (adjustment.status !== "REQUESTED") {
    throw conflict(`Only REQUESTED adjustments can be rejected (current: ${adjustment.status})`);
  }
  const updated = await prisma.stockAdjustment.update({
    where: { id },
    data: { status: "REJECTED", approvedById: actorId, ...(reason ? { reason } : {}) },
  });
  await audit(actorId, "inventory.adjustment.reject", "StockAdjustment", id, { status: "REJECTED" }, requestId);
  return updated;
}

// ---------- Transfers ----------

export async function createTransfer(input: CreateTransferInput, actorId: string | null, requestId?: string) {
  const [source, destination] = await Promise.all([
    prisma.warehouse.findUnique({ where: { id: input.sourceWarehouseId } }),
    prisma.warehouse.findUnique({ where: { id: input.destinationWarehouseId } }),
  ]);
  if (!source || !destination) throw notFound("Warehouse not found");
  for (const line of input.lines) {
    if (line.unitId) {
      const unit = await prisma.inventoryUnit.findUnique({ where: { id: line.unitId } });
      if (!unit) throw notFound("Transfer line unit not found");
      if (unit.warehouseId !== input.sourceWarehouseId) {
        throw unprocessable("Transfer line unit is not in the source warehouse");
      }
    } else if (line.batchId) {
      const batch = await prisma.stockBatch.findUnique({ where: { id: line.batchId } });
      if (!batch) throw notFound("Transfer line batch not found");
    }
  }
  const created = await prisma.$transaction(async (tx) => {
    const transfer = await tx.transfer.create({
      data: {
        sourceWarehouseId: input.sourceWarehouseId,
        destinationWarehouseId: input.destinationWarehouseId,
        status: "DRAFT",
      },
    });
    await tx.transferLine.createMany({
      data: input.lines.map((l) => ({
        transferId: transfer.id,
        unitId: l.unitId ?? null,
        batchId: l.batchId ?? null,
        quantity: l.quantity,
      })),
    });
    return tx.transfer.findUniqueOrThrow({ where: { id: transfer.id }, include: { lines: true } });
  });
  await audit(actorId, "inventory.transfer.create", "Transfer", created.id, {
    source: input.sourceWarehouseId,
    destination: input.destinationWarehouseId,
  }, requestId);
  return created;
}

export async function dispatchTransfer(id: string, actorId: string | null, requestId?: string) {
  const dispatched = await prisma.$transaction(async (tx) => {
    const transfer = await tx.transfer.findUnique({ where: { id }, include: { lines: true } });
    if (!transfer) throw notFound("Transfer not found");
    if (transfer.status !== "DRAFT") {
      throw conflict(`Only DRAFT transfers can be dispatched (current: ${transfer.status})`);
    }
    for (const line of transfer.lines) {
      if (line.unitId) {
        await tx.stockMovement.create({
          data: {
            unitId: line.unitId,
            warehouseId: transfer.sourceWarehouseId,
            quantity: line.quantity,
            reason: "TRANSFER_OUT",
            sourceType: "TRANSFER",
            sourceId: transfer.id,
            actorId,
          },
        });
      } else if (line.batchId) {
        const balance = await tx.inventoryBalance.findFirst({
          where: { batchId: line.batchId, warehouseId: transfer.sourceWarehouseId, binId: null },
        });
        if (!balance || balance.onHand < line.quantity) {
          throw conflict("Insufficient source balance for transfer line");
        }
        await tx.inventoryBalance.update({
          where: { id: balance.id },
          data: { onHand: balance.onHand - line.quantity, version: { increment: 1 } },
        });
        await tx.stockMovement.create({
          data: {
            batchId: line.batchId,
            warehouseId: transfer.sourceWarehouseId,
            quantity: -line.quantity,
            reason: "TRANSFER_OUT",
            sourceType: "TRANSFER",
            sourceId: transfer.id,
            actorId,
          },
        });
      }
    }
    return tx.transfer.update({
      where: { id },
      data: { status: "DISPATCHED" },
      include: { lines: true },
    });
  });
  await audit(actorId, "inventory.transfer.dispatch", "Transfer", id, { status: "DISPATCHED" }, requestId);
  return dispatched;
}

export async function receiveTransfer(id: string, actorId: string | null, requestId?: string) {
  const received = await prisma.$transaction(async (tx) => {
    const transfer = await tx.transfer.findUnique({ where: { id }, include: { lines: true } });
    if (!transfer) throw notFound("Transfer not found");
    if (transfer.status !== "DISPATCHED" && transfer.status !== "IN_TRANSIT") {
      throw conflict(`Only DISPATCHED transfers can be received (current: ${transfer.status})`);
    }
    for (const line of transfer.lines) {
      if (line.unitId) {
        await tx.inventoryUnit.update({
          where: { id: line.unitId },
          data: { warehouseId: transfer.destinationWarehouseId, binId: null },
        });
        await tx.stockMovement.create({
          data: {
            unitId: line.unitId,
            warehouseId: transfer.destinationWarehouseId,
            quantity: line.quantity,
            reason: "TRANSFER_IN",
            sourceType: "TRANSFER",
            sourceId: transfer.id,
            actorId,
          },
        });
      } else if (line.batchId) {
        const balance = await tx.inventoryBalance.findFirst({
          where: { batchId: line.batchId, warehouseId: transfer.destinationWarehouseId, binId: null },
        });
        if (balance) {
          await tx.inventoryBalance.update({
            where: { id: balance.id },
            data: { onHand: balance.onHand + line.quantity, version: { increment: 1 } },
          });
        } else {
          await tx.inventoryBalance.create({
            data: { batchId: line.batchId, warehouseId: transfer.destinationWarehouseId, onHand: line.quantity },
          });
        }
        await tx.stockMovement.create({
          data: {
            batchId: line.batchId,
            warehouseId: transfer.destinationWarehouseId,
            quantity: line.quantity,
            reason: "TRANSFER_IN",
            sourceType: "TRANSFER",
            sourceId: transfer.id,
            actorId,
          },
        });
      }
    }
    return tx.transfer.update({
      where: { id },
      data: { status: "RECEIVED" },
      include: { lines: true },
    });
  });
  await audit(actorId, "inventory.transfer.receive", "Transfer", id, { status: "RECEIVED" }, requestId);
  return received;
}

// ---------- Warehouses / bins ----------

export async function listWarehouses() {
  return prisma.warehouse.findMany({ orderBy: { name: "asc" } });
}

export async function createWarehouse(input: CreateWarehouseInput, actorId: string | null, requestId?: string) {
  const created = await prisma.warehouse.create({
    data: {
      code: input.code.toUpperCase(),
      name: input.name,
      address: input.address,
      status: input.status ?? "ACTIVE",
    },
  });
  await audit(actorId, "inventory.warehouse.create", "Warehouse", created.id, { code: created.code }, requestId);
  return created;
}

export async function updateWarehouse(
  id: string,
  input: UpdateWarehouseInput,
  actorId: string | null,
  requestId?: string,
) {
  const existing = await prisma.warehouse.findUnique({ where: { id } });
  if (!existing) throw notFound("Warehouse not found");
  const updated = await prisma.warehouse.update({
    where: { id },
    data: {
      ...(input.code !== undefined ? { code: input.code.toUpperCase() } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
  });
  await audit(actorId, "inventory.warehouse.update", "Warehouse", id, { code: updated.code }, requestId);
  return updated;
}

export async function listBins(warehouseId: string) {
  const warehouse = await prisma.warehouse.findUnique({ where: { id: warehouseId } });
  if (!warehouse) throw notFound("Warehouse not found");
  return prisma.bin.findMany({ where: { warehouseId }, orderBy: { code: "asc" } });
}

// ---------- Admin reads: warehouse detail / stock (Bug H) ----------

export async function getWarehouse(id: string) {
  const row = await prisma.warehouse.findUnique({
    where: { id },
    include: {
      bins: { orderBy: { code: "asc" } },
      _count: { select: { units: true, balances: true } },
    },
  });
  if (!row) throw notFound("Warehouse not found");
  return row;
}

/** Stock in one warehouse: quantity balances (with batch/variant) as the
 * paginated list, plus the serialized units held there. Unit rows keep the
 * sibling route's shape (receivedCost is admin-only data, already exposed by
 * GET /admin/units/:id, so it is not stripped here). */
export async function listWarehouseStock(warehouseId: string, limit: number, offset: number) {
  const warehouse = await prisma.warehouse.findUnique({ where: { id: warehouseId }, select: { id: true, code: true, name: true } });
  if (!warehouse) throw notFound("Warehouse not found");
  const [balanceTotal, balances, unitTotal, units] = await Promise.all([
    prisma.inventoryBalance.count({ where: { warehouseId } }),
    prisma.inventoryBalance.findMany({
      where: { warehouseId },
      include: {
        batch: { include: { variant: { include: { model: { select: { name: true, slug: true } } } }, condition: true } },
        bin: { select: { id: true, code: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: limit,
      skip: offset,
    }),
    prisma.inventoryUnit.count({ where: { warehouseId } }),
    prisma.inventoryUnit.findMany({
      where: { warehouseId },
      include: {
        variant: { include: { model: { select: { name: true, slug: true } } } },
        condition: true,
        bin: { select: { id: true, code: true } },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { warehouse, balances: { rows: balances, total: balanceTotal }, units: { rows: units, total: unitTotal } };
}

export async function createBin(warehouseId: string, input: CreateBinInput, actorId: string | null, requestId?: string) {
  const warehouse = await prisma.warehouse.findUnique({ where: { id: warehouseId } });
  if (!warehouse) throw notFound("Warehouse not found");
  const created = await prisma.bin.create({
    data: { warehouseId, code: input.code },
  });
  await audit(actorId, "inventory.bin.create", "Bin", created.id, { code: created.code }, requestId);
  return created;
}

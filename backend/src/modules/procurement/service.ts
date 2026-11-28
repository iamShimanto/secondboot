import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { auditLog } from "../../lib/audit";
import { conflict, notFound, unprocessable } from "../../lib/http";
import { sha256 } from "../../lib/http";
import { PO_TRANSITIONS, UNIT_TRANSITIONS, assertTransition } from "../../lib/stateMachines";
import { isValidImei, normalizeIdentifier } from "../../lib/imei";
import type {
  ApprovePurchaseOrderInput,
  CreatePurchaseOrderInput,
  CreateSupplierInput,
  CreateSupplierPaymentInput,
  CreateSupplierReturnInput,
  ReceivePurchaseOrderInput,
  UpdatePurchaseOrderInput,
  UpdateSupplierInput,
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

// ---------- Suppliers ----------

export async function listSuppliers(limit: number, offset: number) {
  const [total, rows] = await Promise.all([
    prisma.supplier.count(),
    prisma.supplier.findMany({ orderBy: { name: "asc" }, take: limit, skip: offset }),
  ]);
  return { rows, total };
}

export async function createSupplier(input: CreateSupplierInput, actorId: string | null, requestId?: string) {
  const created = await prisma.supplier.create({
    data: {
      name: input.name,
      contactName: input.contactName,
      phone: input.phone,
      email: input.email,
      address: input.address,
      status: input.status ?? "ACTIVE",
      terms: input.terms !== undefined ? (input.terms as unknown as Prisma.InputJsonValue) : undefined,
    },
  });
  await audit(actorId, "purchasing.supplier.create", "Supplier", created.id, { name: created.name }, requestId);
  return created;
}

export async function getSupplier(id: string) {
  const supplier = await prisma.supplier.findUnique({
    where: { id },
    include: {
      purchaseOrders: { orderBy: { createdAt: "desc" }, take: 20 },
      returns: { orderBy: { createdAt: "desc" }, take: 20 },
      payments: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
  if (!supplier) throw notFound("Supplier not found");
  return supplier;
}

export async function updateSupplier(id: string, input: UpdateSupplierInput, actorId: string | null, requestId?: string) {
  const existing = await prisma.supplier.findUnique({ where: { id } });
  if (!existing) throw notFound("Supplier not found");
  const updated = await prisma.supplier.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.contactName !== undefined ? { contactName: input.contactName } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.terms !== undefined
        ? { terms: input.terms === null ? Prisma.JsonNull : (input.terms as unknown as Prisma.InputJsonValue) }
        : {}),
    },
  });
  await audit(actorId, "purchasing.supplier.update", "Supplier", id, { name: updated.name }, requestId);
  return updated;
}

// ---------- Purchase orders ----------

async function nextPoNumber(tx: Tx): Promise<string> {
  const year = new Date().getFullYear();
  const setting = await tx.appSetting.upsert({
    where: { key: "po_seq" },
    update: {},
    create: { key: "po_seq", value: { seq: 0 } },
  });
  const value = setting.value as unknown as { seq?: number };
  const seq = (typeof value.seq === "number" ? value.seq : 0) + 1;
  await tx.appSetting.update({ where: { key: "po_seq" }, data: { value: { seq } } });
  return `PO-${year}-${String(seq).padStart(4, "0")}`;
}

export async function createPurchaseOrder(input: CreatePurchaseOrderInput, actorId: string | null, requestId?: string) {
  const [supplier, warehouse] = await Promise.all([
    prisma.supplier.findUnique({ where: { id: input.supplierId } }),
    prisma.warehouse.findUnique({ where: { id: input.warehouseId } }),
  ]);
  if (!supplier) throw notFound("Supplier not found");
  if (!warehouse) throw notFound("Warehouse not found");
  const variantIds = [...new Set(input.lines.map((l) => l.variantId))];
  const variants = await prisma.productVariant.findMany({ where: { id: { in: variantIds } }, select: { id: true } });
  if (variants.length !== variantIds.length) throw notFound("One or more variants not found");
  const conditionIds = [...new Set(input.lines.map((l) => l.conditionId).filter((c): c is string => Boolean(c)))];
  if (conditionIds.length > 0) {
    const conditions = await prisma.conditionDefinition.findMany({
      where: { id: { in: conditionIds } },
      select: { id: true },
    });
    if (conditions.length !== conditionIds.length) throw notFound("One or more conditions not found");
  }
  const subtotal = input.lines.reduce((a, l) => a + l.unitCost * BigInt(l.orderedQty), 0n);
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const created = await prisma.$transaction(async (tx) => {
        let number = await nextPoNumber(tx);
        if (attempt > 0) number = `${number}-${Date.now().toString().slice(-6)}`;
        const po = await tx.purchaseOrder.create({
          data: {
            number,
            supplierId: input.supplierId,
            warehouseId: input.warehouseId,
            status: "DRAFT",
            currency: input.currency ?? "BDT",
            subtotalMinor: subtotal,
            totalMinor: subtotal,
          },
        });
        await tx.purchaseOrderLine.createMany({
          data: input.lines.map((l) => ({
            poId: po.id,
            variantId: l.variantId,
            conditionId: l.conditionId ?? null,
            orderedQty: l.orderedQty,
            unitCost: l.unitCost,
          })),
        });
        return tx.purchaseOrder.findUniqueOrThrow({
          where: { id: po.id },
          include: { lines: true, supplier: { select: { id: true, name: true } } },
        });
      });
      await audit(actorId, "purchasing.po.create", "PurchaseOrder", created.id, { number: created.number }, requestId);
      return created;
    } catch (err) {
      lastError = err;
      const e = err as { code?: string };
      if (e?.code === "P2002") continue; // PO number collision: retry with a Date.now suffix.
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Failed to create purchase order");
}

export async function listPurchaseOrders(status: string | undefined, supplierId: string | undefined, limit: number, offset: number) {
  const where: Prisma.PurchaseOrderWhereInput = {
    ...(status ? { status: status as Prisma.PurchaseOrderWhereInput["status"] } : {}),
    ...(supplierId ? { supplierId } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.purchaseOrder.count({ where }),
    prisma.purchaseOrder.findMany({
      where,
      include: {
        supplier: { select: { id: true, name: true } },
        warehouse: { select: { id: true, code: true, name: true } },
        lines: true,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getPurchaseOrder(id: string) {
  const po = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: {
      supplier: true,
      warehouse: true,
      lines: { include: { variant: { include: { model: { select: { name: true, slug: true } } } } } },
      approvals: { orderBy: { createdAt: "desc" } },
      receipts: { include: { lines: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!po) throw notFound("Purchase order not found");
  return po;
}

export async function updatePurchaseOrder(
  id: string,
  input: UpdatePurchaseOrderInput,
  actorId: string | null,
  requestId?: string,
  expectedVersion?: number,
) {
  const updated = await prisma.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.findUnique({ where: { id }, include: { lines: true } });
    if (!po) throw notFound("Purchase order not found");
    // Only a DRAFT can be edited: once submitted, the approval/receipt trail
    // owns the PO's supplier, warehouse and lines.
    if (po.status !== "DRAFT") {
      throw conflict(`Only DRAFT purchase orders can be edited (current: ${po.status})`);
    }
    if (expectedVersion !== undefined && po.version !== expectedVersion) {
      throw conflict(`Purchase order version mismatch: expected ${po.version}`);
    }
    if (input.supplierId !== undefined) {
      const supplier = await tx.supplier.findUnique({ where: { id: input.supplierId } });
      if (!supplier) throw notFound("Supplier not found");
    }
    if (input.warehouseId !== undefined) {
      const warehouse = await tx.warehouse.findUnique({ where: { id: input.warehouseId } });
      if (!warehouse) throw notFound("Warehouse not found");
    }
    let subtotal: bigint | undefined;
    if (input.lines !== undefined) {
      const variantIds = [...new Set(input.lines.map((l) => l.variantId))];
      const variants = await tx.productVariant.findMany({ where: { id: { in: variantIds } }, select: { id: true } });
      if (variants.length !== variantIds.length) throw notFound("One or more variants not found");
      const conditionIds = [...new Set(input.lines.map((l) => l.conditionId).filter((c): c is string => Boolean(c)))];
      if (conditionIds.length > 0) {
        const conditions = await tx.conditionDefinition.findMany({ where: { id: { in: conditionIds } }, select: { id: true } });
        if (conditions.length !== conditionIds.length) throw notFound("One or more conditions not found");
      }
      subtotal = input.lines.reduce((a, l) => a + l.unitCost * BigInt(l.orderedQty), 0n);
      await tx.purchaseOrderLine.deleteMany({ where: { poId: id } });
      await tx.purchaseOrderLine.createMany({
        data: input.lines.map((l) => ({
          poId: id,
          variantId: l.variantId,
          conditionId: l.conditionId ?? null,
          orderedQty: l.orderedQty,
          unitCost: l.unitCost,
        })),
      });
    }
    return tx.purchaseOrder.update({
      where: { id },
      data: {
        ...(input.supplierId !== undefined ? { supplierId: input.supplierId } : {}),
        ...(input.warehouseId !== undefined ? { warehouseId: input.warehouseId } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(subtotal !== undefined ? { subtotalMinor: subtotal, totalMinor: subtotal } : {}),
        version: { increment: 1 },
      },
      include: { lines: true, supplier: { select: { id: true, name: true } } },
    });
  });
  await audit(actorId, "purchasing.po.update", "PurchaseOrder", id, { number: updated.number }, requestId);
  return updated;
}

export async function submitPurchaseOrder(id: string, actorId: string | null, requestId?: string) {
  const po = await prisma.purchaseOrder.findUnique({ where: { id } });
  if (!po) throw notFound("Purchase order not found");
  assertTransition(PO_TRANSITIONS, po.status, "SUBMITTED", "PurchaseOrder");
  const updated = await prisma.purchaseOrder.update({ where: { id }, data: { status: "SUBMITTED" } });
  await audit(actorId, "purchasing.po.submit", "PurchaseOrder", id, { status: "SUBMITTED" }, requestId);
  return updated;
}

export async function approvePurchaseOrder(
  id: string,
  actorId: string | null,
  requestId?: string,
  input?: ApprovePurchaseOrderInput,
) {
  const approved = await prisma.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.findUnique({ where: { id } });
    if (!po) throw notFound("Purchase order not found");
    assertTransition(PO_TRANSITIONS, po.status, "APPROVED", "PurchaseOrder");
    await tx.purchaseApproval.create({
      data: {
        poId: id,
        approverId: actorId ?? "00000000-0000-0000-0000-000000000000",
        decision: "APPROVED",
        reason: input?.reason ?? null,
      },
    });
    return tx.purchaseOrder.update({ where: { id }, data: { status: "APPROVED" } });
  });
  await audit(actorId, "purchasing.po.approve", "PurchaseOrder", id, { status: "APPROVED" }, requestId);
  return approved;
}

export async function cancelPurchaseOrder(id: string, actorId: string | null, requestId?: string) {
  const po = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: { lines: { select: { receivedQty: true } } },
  });
  if (!po) throw notFound("Purchase order not found");
  if (po.lines.some((l) => l.receivedQty > 0)) {
    throw conflict("Purchase order cannot be cancelled: some quantity has already been received");
  }
  assertTransition(PO_TRANSITIONS, po.status, "CANCELLED", "PurchaseOrder");
  const updated = await prisma.purchaseOrder.update({ where: { id }, data: { status: "CANCELLED" } });
  await audit(actorId, "purchasing.po.cancel", "PurchaseOrder", id, { status: "CANCELLED" }, requestId);
  return updated;
}

// ---------- Receiving ----------

type NormalizedIdentifier = { type: string; value: string; issuer: string | null };

function normalizeIdentifiers(raw: ReceivePurchaseOrderInput["lines"][number]["identifiers"]): NormalizedIdentifier[] {
  if (!raw) return [];
  return raw.map((item) => {
    if (typeof item === "string") return { type: "SERIAL", value: item, issuer: null };
    return { type: item.type.toUpperCase(), value: item.value, issuer: item.issuer ?? null };
  });
}

export async function receivePurchaseOrder(
  id: string,
  input: ReceivePurchaseOrderInput,
  actorId: string | null,
  idempotencyKey: string | undefined,
  requestId?: string,
) {
  const payloadHash = sha256(JSON.stringify(input));
  const actorScope = `po-receive:${id}`;
  if (idempotencyKey) {
    const existing = await prisma.idempotencyKey.findUnique({
      where: { actorScope_key: { actorScope, key: idempotencyKey } },
    });
    if (existing) {
      if (existing.payloadHash !== payloadHash) {
        throw conflict("Idempotency-Key was already used with a different payload");
      }
      const receiptId = existing.responseRef;
      if (receiptId) {
        const receipt = await prisma.goodsReceipt.findUnique({
          where: { id: receiptId },
          include: { lines: true },
        });
        if (receipt) return { receipt, replayed: true };
      }
      throw conflict("Idempotency-Key already used");
    }
  }

  const receipt = await prisma.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.findUnique({
      where: { id },
      include: { lines: { include: { variant: true } } },
    });
    if (!po) throw notFound("Purchase order not found");
    if (po.version !== input.version) {
      throw conflict(`Purchase order version mismatch: expected ${po.version}`);
    }
    if (po.status !== "APPROVED" && po.status !== "PARTIALLY_RECEIVED") {
      throw unprocessable(`Only APPROVED purchase orders can be received (current: ${po.status})`);
    }
    const warehouse = await tx.warehouse.findUnique({ where: { id: input.warehouseId } });
    if (!warehouse) throw notFound("Warehouse not found");
    const lineById = new Map(po.lines.map((l) => [l.id, l]));
    for (const line of input.lines) {
      const poLine = lineById.get(line.purchaseOrderLineId);
      if (!poLine) throw notFound(`Purchase order line not found: ${line.purchaseOrderLineId}`);
      if (line.quantity > poLine.orderedQty - poLine.receivedQty) {
        throw conflict(
          `Receive quantity ${line.quantity} exceeds remaining ${poLine.orderedQty - poLine.receivedQty} for line ${line.purchaseOrderLineId}`,
        );
      }
      for (const ident of normalizeIdentifiers(line.identifiers)) {
        if (ident.type === "IMEI" && !isValidImei(ident.value)) {
          throw unprocessable(`Invalid IMEI: ${ident.value}`);
        }
      }
    }
    const goodsReceipt = await tx.goodsReceipt.create({
      data: { poId: id, warehouseId: input.warehouseId, status: "RECEIVED", receivedById: actorId },
    });
    for (const line of input.lines) {
      const poLine = lineById.get(line.purchaseOrderLineId);
      if (!poLine) continue;
      const receiptLine = await tx.goodsReceiptLine.create({
        data: {
          receiptId: goodsReceipt.id,
          poLineId: poLine.id,
          acceptedQty: line.quantity,
          rejectedQty: 0,
          batchCode: line.batchCode ?? null,
        },
      });
      const identifiers = normalizeIdentifiers(line.identifiers);
      if (poLine.variant.trackingMode === "SERIALIZED") {
        if (identifiers.length > 0 && identifiers.length !== line.quantity) {
          throw unprocessable(
            `Serialized receive needs exactly one identifier per unit (${line.quantity} expected, ${identifiers.length} given)`,
          );
        }
        const existingCount = await tx.inventoryUnit.count({ where: { variantId: poLine.variantId } });
        for (let i = 0; i < line.quantity; i++) {
          const internalCode = `UNIT-${poLine.variant.sku}-${String(existingCount + i + 1).padStart(4, "0")}`;
          const unit = await tx.inventoryUnit.create({
            data: {
              variantId: poLine.variantId,
              internalCode,
              conditionId: poLine.conditionId ?? (await tx.conditionDefinition.findFirstOrThrow({ select: { id: true } })).id,
              warehouseId: input.warehouseId,
              status: "RECEIVED",
              receivedCost: poLine.unitCost,
              currency: po.currency,
            },
          });
          const ident = identifiers[i];
          if (ident) {
            const normalized = normalizeIdentifier(ident.value);
            // findFirst (not findUnique): the compound-unique input type requires a
            // non-null issuer, but issuer is nullable in the schema.
            const dup = await tx.productIdentifier.findFirst({
              where: {
                type: ident.type,
                issuer: ident.issuer,
                normalizedValue: normalized,
              },
            });
            if (dup) throw conflict(`Identifier already exists: ${ident.type} ${ident.value}`);
            await tx.productIdentifier.create({
              data: {
                unitId: unit.id,
                type: ident.type,
                issuer: ident.issuer,
                value: ident.value,
                normalizedValue: normalized,
              },
            });
          }
          await tx.stockMovement.create({
            data: {
              unitId: unit.id,
              warehouseId: input.warehouseId,
              quantity: 1,
              reason: "RECEIPT",
              toStatus: "RECEIVED",
              sourceType: "GOODS_RECEIPT",
              sourceId: goodsReceipt.id,
              actorId,
            },
          });
        }
      } else {
        const batchCode = line.batchCode ?? `BATCH-${po.number}-${poLine.id.slice(0, 8)}`;
        const batch = await tx.stockBatch.upsert({
          where: { variantId_batchCode: { variantId: poLine.variantId, batchCode } },
          update: {},
          create: {
            variantId: poLine.variantId,
            conditionId: poLine.conditionId ?? (await tx.conditionDefinition.findFirstOrThrow({ select: { id: true } })).id,
            receiptLineId: receiptLine.id,
            batchCode,
            unitCost: poLine.unitCost,
            currency: po.currency,
          },
        });
        const balance = await tx.inventoryBalance.findFirst({
          where: { batchId: batch.id, warehouseId: input.warehouseId, binId: null },
        });
        if (balance) {
          await tx.inventoryBalance.update({
            where: { id: balance.id },
            data: { onHand: balance.onHand + line.quantity, version: { increment: 1 } },
          });
        } else {
          await tx.inventoryBalance.create({
            data: { batchId: batch.id, warehouseId: input.warehouseId, onHand: line.quantity },
          });
        }
        await tx.stockMovement.create({
          data: {
            batchId: batch.id,
            warehouseId: input.warehouseId,
            quantity: line.quantity,
            reason: "RECEIPT",
            sourceType: "GOODS_RECEIPT",
            sourceId: goodsReceipt.id,
            actorId,
          },
        });
      }
      await tx.purchaseOrderLine.update({
        where: { id: poLine.id },
        data: { receivedQty: poLine.receivedQty + line.quantity },
      });
    }
    const updatedLines = await tx.purchaseOrderLine.findMany({ where: { poId: id } });
    const fullyReceived = updatedLines.every((l) => l.receivedQty >= l.orderedQty);
    const newStatus = fullyReceived ? "RECEIVED" : "PARTIALLY_RECEIVED";
    assertTransition(PO_TRANSITIONS, po.status, newStatus, "PurchaseOrder");
    await tx.purchaseOrder.update({
      where: { id },
      data: { status: newStatus, version: { increment: 1 } },
    });
    return tx.goodsReceipt.findUniqueOrThrow({
      where: { id: goodsReceipt.id },
      include: { lines: true, po: { select: { id: true, number: true, status: true } } },
    });
  });

  if (idempotencyKey) {
    await prisma.idempotencyKey
      .create({
        data: {
          actorScope,
          key: idempotencyKey,
          payloadHash,
          responseRef: receipt.id,
          responseBody: { receiptId: receipt.id },
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      })
      .catch(() => undefined);
  }
  await audit(actorId, "purchasing.po.receive", "PurchaseOrder", id, { receiptId: receipt.id }, requestId);
  return { receipt, replayed: false };
}

export async function listReceipts(limit: number, offset: number) {
  const [total, rows] = await Promise.all([
    prisma.goodsReceipt.count(),
    prisma.goodsReceipt.findMany({
      include: {
        po: { select: { id: true, number: true } },
        warehouse: { select: { id: true, code: true, name: true } },
        lines: true,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getReceipt(id: string) {
  const receipt = await prisma.goodsReceipt.findUnique({
    where: { id },
    include: {
      po: { include: { supplier: { select: { id: true, name: true } }, lines: true } },
      warehouse: true,
      lines: { include: { poLine: { include: { variant: { include: { model: { select: { name: true } } } } } }, batches: true } },
    },
  });
  if (!receipt) throw notFound("Receipt not found");
  return receipt;
}

// ---------- Supplier returns / payments ----------

export async function createSupplierReturn(input: CreateSupplierReturnInput, actorId: string | null, requestId?: string) {
  const supplier = await prisma.supplier.findUnique({ where: { id: input.supplierId } });
  if (!supplier) throw notFound("Supplier not found");
  if (input.receiptId) {
    const receipt = await prisma.goodsReceipt.findUnique({ where: { id: input.receiptId } });
    if (!receipt) throw notFound("Receipt not found");
  }
  const created = await prisma.$transaction(async (tx) => {
    const supplierReturn = await tx.supplierReturn.create({
      data: {
        supplierId: input.supplierId,
        receiptId: input.receiptId ?? null,
        status: "REQUESTED",
        reason: input.reason,
      },
    });
    for (const line of input.lines) {
      if (line.unitId) {
        const unit = await tx.inventoryUnit.findUnique({ where: { id: line.unitId } });
        if (!unit) throw notFound("Return line unit not found");
        // Move the unit to SUPPLIER_RETURNED only when the state machine allows it.
        if ((UNIT_TRANSITIONS[unit.status] ?? []).includes("SUPPLIER_RETURNED")) {
          await tx.inventoryUnit.update({ where: { id: unit.id }, data: { status: "SUPPLIER_RETURNED" } });
          await tx.stockMovement.create({
            data: {
              unitId: unit.id,
              warehouseId: unit.warehouseId,
              quantity: line.quantity,
              reason: "RETURN",
              fromStatus: unit.status,
              toStatus: "SUPPLIER_RETURNED",
              sourceType: "SUPPLIER_RETURN",
              sourceId: supplierReturn.id,
              actorId,
            },
          });
        }
      } else if (line.batchId) {
        const batch = await tx.stockBatch.findUnique({ where: { id: line.batchId } });
        if (!batch) throw notFound("Return line batch not found");
      }
      await tx.supplierReturnLine.create({
        data: {
          returnId: supplierReturn.id,
          unitId: line.unitId ?? null,
          batchId: line.batchId ?? null,
          quantity: line.quantity,
          amountMinor: line.amountMinor,
        },
      });
    }
    return tx.supplierReturn.findUniqueOrThrow({
      where: { id: supplierReturn.id },
      include: { lines: true },
    });
  });
  await audit(actorId, "purchasing.supplier-return.create", "SupplierReturn", created.id, {
    supplierId: input.supplierId,
  }, requestId);
  return created;
}

// ---------- Admin reads: supplier payments / returns (Bug H) ----------

export async function listSupplierPayments(
  filters: { supplierId?: string; poId?: string },
  limit: number,
  offset: number,
) {
  const where: Prisma.SupplierPaymentWhereInput = {
    ...(filters.supplierId ? { supplierId: filters.supplierId } : {}),
    ...(filters.poId ? { poId: filters.poId } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.supplierPayment.count({ where }),
    prisma.supplierPayment.findMany({
      where,
      include: {
        supplier: { select: { id: true, name: true } },
        allocations: true,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getSupplierPayment(id: string) {
  const row = await prisma.supplierPayment.findUnique({
    where: { id },
    include: {
      supplier: { select: { id: true, name: true, email: true, phone: true } },
      allocations: true,
    },
  });
  if (!row) throw notFound("Supplier payment not found");
  return row;
}

export async function listSupplierReturns(
  filters: { supplierId?: string; status?: string },
  limit: number,
  offset: number,
) {
  const where: Prisma.SupplierReturnWhereInput = {
    ...(filters.supplierId ? { supplierId: filters.supplierId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.supplierReturn.count({ where }),
    prisma.supplierReturn.findMany({
      where,
      include: {
        supplier: { select: { id: true, name: true } },
        lines: true,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getSupplierReturn(id: string) {
  const row = await prisma.supplierReturn.findUnique({
    where: { id },
    include: {
      supplier: { select: { id: true, name: true, email: true, phone: true } },
      lines: true,
    },
  });
  if (!row) throw notFound("Supplier return not found");
  return row;
}

export async function createSupplierPayment(input: CreateSupplierPaymentInput, actorId: string | null, requestId?: string) {
  const supplier = await prisma.supplier.findUnique({ where: { id: input.supplierId } });
  if (!supplier) throw notFound("Supplier not found");
  const allocations = input.allocations ?? [];
  const allocatedTotal = allocations.reduce((a, al) => a + al.amountMinor, 0n);
  if (allocatedTotal > input.amountMinor) {
    throw unprocessable(
      `Total allocated ${allocatedTotal.toString()} exceeds payment amount ${input.amountMinor.toString()}`,
    );
  }
  if (allocations.length > 0) {
    const poIds = [...new Set(allocations.map((a) => a.poId))];
    const pos = await prisma.purchaseOrder.findMany({
      where: { id: { in: poIds }, supplierId: input.supplierId },
      select: { id: true },
    });
    if (pos.length !== poIds.length) {
      throw notFound("One or more allocation purchase orders not found for this supplier");
    }
  }
  const created = await prisma.$transaction(async (tx) => {
    const payment = await tx.supplierPayment.create({
      data: {
        supplierId: input.supplierId,
        poId: input.poId ?? null,
        amountMinor: input.amountMinor,
        currency: "BDT",
        method: input.method,
        reference: input.reference,
        paidAt: input.paidAt ?? null,
      },
    });
    if (allocations.length > 0) {
      await tx.supplierPaymentAllocation.createMany({
        data: allocations.map((a) => ({ paymentId: payment.id, poId: a.poId, amountMinor: a.amountMinor })),
      });
    }
    return tx.supplierPayment.findUniqueOrThrow({
      where: { id: payment.id },
      include: { allocations: true },
    });
  });
  await audit(actorId, "purchasing.supplier-payment.create", "SupplierPayment", created.id, {
    supplierId: input.supplierId,
    amountMinor: input.amountMinor.toString(),
  }, requestId);
  return created;
}

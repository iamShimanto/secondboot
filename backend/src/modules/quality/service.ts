import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { auditLog } from "../../lib/audit";
import { conflict, notFound, unprocessable } from "../../lib/http";
import { INSPECTION_TRANSITIONS, UNIT_TRANSITIONS, assertTransition } from "../../lib/stateMachines";
import type {
  AddRepairPartInput,
  AdjustPartStockInput,
  ApproveInspectionInput,
  ApproveRepairInput,
  CreateInspectionInput,
  CreateInspectionTemplateInput,
  CreatePartInput,
  CreateRepairInput,
  DiagnoseRepairInput,
  SubmitInspectionResultsInput,
  UpdatePartInput,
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

/** RepairJob has no shared state machine in lib/stateMachines; this is its local allow-list. */
const REPAIR_TRANSITIONS: Record<string, string[]> = {
  OPEN: ["DIAGNOSED", "CANCELLED"],
  DIAGNOSED: ["APPROVED", "CANCELLED"],
  APPROVED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: ["REINSPECTION", "CLOSED"],
  REINSPECTION: ["CLOSED"],
  CLOSED: [],
  CANCELLED: [],
};

// ---------- Inspection templates ----------

export async function listInspectionTemplates(categoryId?: string, status?: string) {
  return prisma.inspectionTemplate.findMany({
    where: {
      ...(categoryId ? { categoryId } : {}),
      ...(status ? { status } : {}),
    },
    include: { items: { orderBy: { sortOrder: "asc" } }, category: { select: { id: true, slug: true, title: true } } },
    orderBy: [{ categoryId: "asc" }, { version: "desc" }],
  });
}

export async function createInspectionTemplate(
  input: CreateInspectionTemplateInput,
  actorId: string | null,
  requestId?: string,
) {
  const category = await prisma.category.findUnique({ where: { id: input.categoryId } });
  if (!category) throw notFound("Category not found");
  const created = await prisma.$transaction(async (tx) => {
    const latest = await tx.inspectionTemplate.findFirst({
      where: { categoryId: input.categoryId },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    const version = (latest?.version ?? 0) + 1;
    const template = await tx.inspectionTemplate.create({
      data: {
        categoryId: input.categoryId,
        name: input.name,
        version,
        status: input.status ?? "ACTIVE",
      },
    });
    await tx.inspectionTemplateItem.createMany({
      data: input.items.map((item, i) => ({
        templateId: template.id,
        key: item.key,
        label: item.label,
        type: item.type ?? "PASS_FAIL",
        required: item.required ?? true,
        passRule:
          item.passRule !== undefined ? (item.passRule as unknown as Prisma.InputJsonValue) : undefined,
        sortOrder: item.sortOrder ?? i,
      })),
    });
    return tx.inspectionTemplate.findUniqueOrThrow({
      where: { id: template.id },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    });
  });
  await audit(actorId, "quality.inspection-template.create", "InspectionTemplate", created.id, {
    categoryId: input.categoryId,
    version: String(created.version),
  }, requestId);
  return created;
}

export async function getInspectionTemplate(id: string) {
  const template = await prisma.inspectionTemplate.findUnique({
    where: { id },
    include: { items: { orderBy: { sortOrder: "asc" } }, category: { select: { id: true, slug: true, title: true } } },
  });
  if (!template) throw notFound("Inspection template not found");
  return template;
}

// ---------- Inspections ----------

const inspectionDetailInclude = {
  template: { include: { items: { orderBy: { sortOrder: "asc" } } } },
  unit: { select: { id: true, internalCode: true, status: true, variantId: true } },
  results: { include: { item: { select: { key: true, label: true } } } },
  defects: true,
  approvals: { orderBy: { createdAt: "desc" } },
} satisfies Prisma.DeviceInspectionInclude;

export async function createInspection(input: CreateInspectionInput, actorId: string | null, requestId?: string) {
  const template = await prisma.inspectionTemplate.findUnique({ where: { id: input.templateId } });
  if (!template) throw notFound("Inspection template not found");
  if (input.unitId) {
    const unit = await prisma.inventoryUnit.findUnique({ where: { id: input.unitId } });
    if (!unit) throw notFound("Unit not found");
  }
  if (input.batchId) {
    const batch = await prisma.stockBatch.findUnique({ where: { id: input.batchId } });
    if (!batch) throw notFound("Batch not found");
  }
  const created = await prisma.$transaction(async (tx) => {
    const inspection = await tx.deviceInspection.create({
      data: {
        unitId: input.unitId ?? null,
        batchId: input.batchId ?? null,
        templateId: input.templateId,
        templateVersion: template.version,
        technicianId: input.technicianId ?? null,
        status: "ASSIGNED",
      },
    });
    if (input.unitId) {
      const unit = await tx.inventoryUnit.findUnique({ where: { id: input.unitId } });
      if (unit && (UNIT_TRANSITIONS[unit.status] ?? []).includes("INSPECTION")) {
        await tx.inventoryUnit.update({ where: { id: unit.id }, data: { status: "INSPECTION" } });
        await tx.stockMovement.create({
          data: {
            unitId: unit.id,
            warehouseId: unit.warehouseId,
            quantity: 1,
            reason: "QC_HOLD",
            fromStatus: unit.status,
            toStatus: "INSPECTION",
            sourceType: "INSPECTION",
            sourceId: inspection.id,
            actorId,
          },
        });
      }
    }
    return inspection;
  });
  await audit(actorId, "quality.inspection.create", "DeviceInspection", created.id, {
    templateId: input.templateId,
  }, requestId);
  return created;
}

export async function startInspection(id: string, actorId: string | null, requestId?: string) {
  const inspection = await prisma.deviceInspection.findUnique({ where: { id } });
  if (!inspection) throw notFound("Inspection not found");
  assertTransition(INSPECTION_TRANSITIONS, inspection.status, "IN_PROGRESS", "DeviceInspection");
  const updated = await prisma.deviceInspection.update({
    where: { id },
    data: { status: "IN_PROGRESS", startedAt: new Date() },
  });
  await audit(actorId, "quality.inspection.start", "DeviceInspection", id, { status: "IN_PROGRESS" }, requestId);
  return updated;
}

export async function submitInspectionResults(
  id: string,
  input: SubmitInspectionResultsInput,
  actorId: string | null,
  requestId?: string,
) {
  const updated = await prisma.$transaction(async (tx) => {
    const inspection = await tx.deviceInspection.findUnique({
      where: { id },
      include: { template: { include: { items: { select: { id: true } } } } },
    });
    if (!inspection) throw notFound("Inspection not found");
    if (inspection.status !== "IN_PROGRESS") {
      throw conflict(`Results can only be submitted while IN_PROGRESS (current: ${inspection.status})`);
    }
    const itemIds = new Set(inspection.template.items.map((i) => i.id));
    for (const result of input.results) {
      if (!itemIds.has(result.itemId)) {
        throw unprocessable(`Result item does not belong to this inspection's template: ${result.itemId}`);
      }
    }
    for (const result of input.results) {
      await tx.inspectionResult.upsert({
        where: { inspectionId_itemId: { inspectionId: id, itemId: result.itemId } },
        update: {
          value: result.value ?? null,
          outcome: result.outcome ?? null,
          notes: result.notes ?? null,
        },
        create: {
          inspectionId: id,
          itemId: result.itemId,
          value: result.value ?? null,
          outcome: result.outcome ?? null,
          notes: result.notes ?? null,
        },
      });
    }
    const defects = input.defects ?? [];
    // A re-submission replaces the previously recorded defects for this inspection.
    await tx.defect.deleteMany({ where: { inspectionId: id } });
    if (defects.length > 0) {
      await tx.defect.createMany({
        data: defects.map((d) => ({
          inspectionId: id,
          severity: d.severity,
          description: d.description,
          publicDisclosure: d.publicDisclosure ?? null,
        })),
      });
    }
    const hasFailOutcome = input.results.some((r) => r.outcome === "FAIL");
    const hasCriticalDefect = defects.some((d) => d.severity === "CRITICAL");
    const outcome = hasFailOutcome || hasCriticalDefect ? "FAIL" : "PASS";
    assertTransition(INSPECTION_TRANSITIONS, inspection.status, outcome, "DeviceInspection");
    return tx.deviceInspection.update({
      where: { id },
      data: { status: outcome, completedAt: new Date() },
      include: inspectionDetailInclude,
    });
  });
  await audit(actorId, "quality.inspection.results", "DeviceInspection", id, {
    outcome: updated.status,
  }, requestId);
  return updated;
}

export async function approveInspection(
  id: string,
  input: ApproveInspectionInput,
  actorId: string | null,
  requestId?: string,
) {
  const approved = await prisma.$transaction(async (tx) => {
    const inspection = await tx.deviceInspection.findUnique({ where: { id } });
    if (!inspection) throw notFound("Inspection not found");
    if (inspection.status !== "PASS" && inspection.status !== "FAIL") {
      throw conflict(`Only PASS or FAIL inspections can be approved (current: ${inspection.status})`);
    }
    await tx.qCApproval.create({
      data: {
        inspectionId: id,
        approverId: actorId ?? "00000000-0000-0000-0000-000000000000",
        decision: "APPROVED",
        grade: input.grade,
        reason: input.reason ?? null,
      },
    });
    if (inspection.status === "PASS") {
      assertTransition(INSPECTION_TRANSITIONS, inspection.status, "APPROVED", "DeviceInspection");
      const updated = await tx.deviceInspection.update({
        where: { id },
        data: { status: "APPROVED", grade: input.grade },
        include: inspectionDetailInclude,
      });
      if (inspection.unitId) {
        const unit = await tx.inventoryUnit.findUnique({ where: { id: inspection.unitId } });
        if (!unit) throw notFound("Unit not found");
        assertTransition(UNIT_TRANSITIONS, unit.status, "QC_APPROVED", "InventoryUnit");
        await tx.inventoryUnit.update({ where: { id: unit.id }, data: { status: "QC_APPROVED" } });
        await tx.stockMovement.create({
          data: {
            unitId: unit.id,
            warehouseId: unit.warehouseId,
            quantity: 1,
            reason: "QC_HOLD",
            fromStatus: unit.status,
            toStatus: "QC_APPROVED",
            sourceType: "QC_APPROVAL",
            sourceId: inspection.id,
            actorId,
          },
        });
      }
      return updated;
    }
    assertTransition(INSPECTION_TRANSITIONS, inspection.status, "REINSPECTION_REQUIRED", "DeviceInspection");
    const updated = await tx.deviceInspection.update({
      where: { id },
      data: { status: "REINSPECTION_REQUIRED", grade: input.grade },
      include: inspectionDetailInclude,
    });
    if (inspection.unitId) {
      const unit = await tx.inventoryUnit.findUnique({ where: { id: inspection.unitId } });
      if (!unit) throw notFound("Unit not found");
      assertTransition(UNIT_TRANSITIONS, unit.status, "REINSPECTION", "InventoryUnit");
      await tx.inventoryUnit.update({ where: { id: unit.id }, data: { status: "REINSPECTION" } });
    }
    return updated;
  });
  await audit(actorId, "quality.inspection.approve", "DeviceInspection", id, {
    grade: input.grade,
    status: approved.status,
  }, requestId);
  return approved;
}

export async function reinspectInspection(id: string, actorId: string | null, requestId?: string) {
  const inspection = await prisma.deviceInspection.findUnique({ where: { id } });
  if (!inspection) throw notFound("Inspection not found");
  assertTransition(INSPECTION_TRANSITIONS, inspection.status, "IN_PROGRESS", "DeviceInspection");
  const updated = await prisma.deviceInspection.update({
    where: { id },
    data: { status: "IN_PROGRESS", startedAt: new Date(), completedAt: null },
  });
  await audit(actorId, "quality.inspection.reinspect", "DeviceInspection", id, { status: "IN_PROGRESS" }, requestId);
  return updated;
}

export async function listInspections(unitId: string | undefined, status: string | undefined, limit: number, offset: number) {
  const where: Prisma.DeviceInspectionWhereInput = {
    ...(unitId ? { unitId } : {}),
    ...(status ? { status: status as Prisma.DeviceInspectionWhereInput["status"] } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.deviceInspection.count({ where }),
    prisma.deviceInspection.findMany({
      where,
      include: inspectionDetailInclude,
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

// ---------- Repairs ----------

const repairDetailInclude = {
  unit: { include: { variant: { include: { model: { select: { name: true, slug: true } } } } } },
  tasks: { orderBy: { createdAt: "asc" } },
  partUsages: { include: { part: { select: { id: true, sku: true, name: true } } } },
  laborCosts: true,
  externalCosts: true,
} satisfies Prisma.RepairJobInclude;

export async function createRepair(input: CreateRepairInput, actorId: string | null, requestId?: string) {
  const unit = await prisma.inventoryUnit.findUnique({ where: { id: input.unitId } });
  if (!unit) throw notFound("Unit not found");
  const created = await prisma.$transaction(async (tx) => {
    const job = await tx.repairJob.create({
      data: {
        unitId: input.unitId,
        status: "OPEN",
        assignedToId: input.assignedToId ?? null,
        diagnosis: input.diagnosis ?? null,
      },
    });
    if ((UNIT_TRANSITIONS[unit.status] ?? []).includes("REPAIR")) {
      await tx.inventoryUnit.update({ where: { id: unit.id }, data: { status: "REPAIR" } });
      await tx.stockMovement.create({
        data: {
          unitId: unit.id,
          warehouseId: unit.warehouseId,
          quantity: 1,
          reason: "REPAIR",
          fromStatus: unit.status,
          toStatus: "REPAIR",
          sourceType: "REPAIR_JOB",
          sourceId: job.id,
          actorId,
        },
      });
    }
    return job;
  });
  await audit(actorId, "quality.repair.create", "RepairJob", created.id, { unitId: input.unitId }, requestId);
  return created;
}

export async function getRepair(id: string) {
  const job = await prisma.repairJob.findUnique({ where: { id }, include: repairDetailInclude });
  if (!job) throw notFound("Repair job not found");
  return job;
}

export async function diagnoseRepair(id: string, input: DiagnoseRepairInput, actorId: string | null, requestId?: string) {
  const job = await prisma.repairJob.findUnique({ where: { id } });
  if (!job) throw notFound("Repair job not found");
  assertTransition(REPAIR_TRANSITIONS, job.status, "DIAGNOSED", "RepairJob");
  const updated = await prisma.repairJob.update({
    where: { id },
    data: { status: "DIAGNOSED", diagnosis: input.diagnosis, assignedToId: input.assignedToId ?? job.assignedToId },
  });
  await audit(actorId, "quality.repair.diagnose", "RepairJob", id, { status: "DIAGNOSED" }, requestId);
  return updated;
}

export async function approveRepair(id: string, input: ApproveRepairInput, actorId: string | null, requestId?: string) {
  const job = await prisma.repairJob.findUnique({ where: { id } });
  if (!job) throw notFound("Repair job not found");
  assertTransition(REPAIR_TRANSITIONS, job.status, "APPROVED", "RepairJob");
  const updated = await prisma.repairJob.update({
    where: { id },
    data: { status: "APPROVED", estimateMinor: input.estimateMinor, approvedById: actorId },
  });
  await audit(actorId, "quality.repair.approve", "RepairJob", id, {
    status: "APPROVED",
    estimateMinor: input.estimateMinor.toString(),
  }, requestId);
  return updated;
}

export async function startRepair(id: string, actorId: string | null, requestId?: string) {
  const job = await prisma.repairJob.findUnique({ where: { id } });
  if (!job) throw notFound("Repair job not found");
  assertTransition(REPAIR_TRANSITIONS, job.status, "IN_PROGRESS", "RepairJob");
  const updated = await prisma.repairJob.update({
    where: { id },
    data: { status: "IN_PROGRESS" },
  });
  await audit(actorId, "quality.repair.start", "RepairJob", id, { status: "IN_PROGRESS" }, requestId);
  return updated;
}

export async function addRepairPart(id: string, input: AddRepairPartInput, actorId: string | null, requestId?: string) {
  const updated = await prisma.$transaction(async (tx) => {
    const job = await tx.repairJob.findUnique({
      where: { id },
      include: { unit: { select: { warehouseId: true } } },
    });
    if (!job) throw notFound("Repair job not found");
    if (job.status !== "APPROVED" && job.status !== "IN_PROGRESS") {
      throw conflict(`Parts can only be added to APPROVED or IN_PROGRESS repairs (current: ${job.status})`);
    }
    const part = await tx.part.findUnique({ where: { id: input.partId } });
    if (!part) throw notFound("Part not found");
    const warehouseId = job.unit.warehouseId;
    // ATOMIC conditional decrement: the UPDATE only touches a row with enough stock.
    // 0 affected rows => insufficient stock (or no stock row) => 409, no negative onHand.
    const affected = await tx.$executeRaw(Prisma.sql`
      UPDATE "PartStock"
      SET "onHand" = "onHand" - ${input.quantity}, "updatedAt" = NOW()
      WHERE "partId" = ${input.partId}::uuid
        AND "warehouseId" = ${warehouseId}::uuid
        AND "onHand" >= ${input.quantity}`);
    if (affected === 0) {
      throw conflict("Insufficient part stock in this warehouse");
    }
    await tx.partUsage.create({
      data: { repairJobId: id, partId: input.partId, quantity: input.quantity, unitCostMinor: part.unitCost },
    });
    await tx.partMovement.create({
      data: { partId: input.partId, quantity: -input.quantity, reason: "REPAIR_USAGE", sourceId: id },
    });
    const nextStatus = job.status === "APPROVED" ? "IN_PROGRESS" : job.status;
    return tx.repairJob.update({
      where: { id },
      data: { status: nextStatus },
      include: repairDetailInclude,
    });
  });
  await audit(actorId, "quality.repair.parts", "RepairJob", id, {
    partId: input.partId,
    quantity: String(input.quantity),
  }, requestId);
  return updated;
}

export async function completeRepair(id: string, actorId: string | null, requestId?: string) {
  const completed = await prisma.$transaction(async (tx) => {
    const job = await tx.repairJob.findUnique({ where: { id } });
    if (!job) throw notFound("Repair job not found");
    assertTransition(REPAIR_TRANSITIONS, job.status, "COMPLETED", "RepairJob");
    const unit = await tx.inventoryUnit.findUnique({ where: { id: job.unitId } });
    if (!unit) throw notFound("Unit not found");
    assertTransition(UNIT_TRANSITIONS, unit.status, "REINSPECTION", "InventoryUnit");
    await tx.inventoryUnit.update({ where: { id: unit.id }, data: { status: "REINSPECTION" } });
    await tx.stockMovement.create({
      data: {
        unitId: unit.id,
        warehouseId: unit.warehouseId,
        quantity: 1,
        reason: "REPAIR",
        fromStatus: unit.status,
        toStatus: "REINSPECTION",
        sourceType: "REPAIR_JOB",
        sourceId: job.id,
        actorId,
      },
    });
    return tx.repairJob.update({
      where: { id },
      data: { status: "COMPLETED" },
      include: repairDetailInclude,
    });
  });
  await audit(actorId, "quality.repair.complete", "RepairJob", id, { status: "COMPLETED" }, requestId);
  return completed;
}

export async function closeRepair(id: string, actorId: string | null, requestId?: string) {
  const job = await prisma.repairJob.findUnique({ where: { id } });
  if (!job) throw notFound("Repair job not found");
  assertTransition(REPAIR_TRANSITIONS, job.status, "CLOSED", "RepairJob");
  const updated = await prisma.repairJob.update({ where: { id }, data: { status: "CLOSED" } });
  await audit(actorId, "quality.repair.close", "RepairJob", id, { status: "CLOSED" }, requestId);
  return updated;
}

// ---------- Parts ----------

export async function listParts(limit: number, offset: number) {
  const [total, rows] = await Promise.all([
    prisma.part.count(),
    prisma.part.findMany({
      include: { stocks: true },
      orderBy: { name: "asc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getPart(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound("Part not found");
  const row = await prisma.part.findUnique({
    where: { id },
    include: { stocks: true, movements: { orderBy: { createdAt: "desc" }, take: 50 }, usages: true },
  });
  if (!row) throw notFound("Part not found");
  return row;
}

export async function createPart(input: CreatePartInput, actorId: string | null, requestId?: string) {
  const created = await prisma.part.create({
    data: { sku: input.sku, name: input.name, unitCost: input.unitCost ?? 0n },
  });
  await audit(actorId, "quality.part.create", "Part", created.id, { sku: created.sku }, requestId);
  return created;
}

export async function updatePart(
  id: string,
  input: UpdatePartInput,
  actorId: string | null,
  requestId?: string,
) {
  const existing = await prisma.part.findUnique({ where: { id } });
  if (!existing) throw notFound("Part not found");
  const updated = await prisma.part.update({
    where: { id },
    data: {
      ...(input.sku !== undefined ? { sku: input.sku } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.unitCost !== undefined ? { unitCost: input.unitCost } : {}),
    },
  });
  await audit(actorId, "quality.part.update", "Part", id, { sku: updated.sku }, requestId);
  return updated;
}

export async function adjustPartStock(
  partId: string,
  input: AdjustPartStockInput,
  actorId: string | null,
  requestId?: string,
) {
  const part = await prisma.part.findUnique({ where: { id: partId } });
  if (!part) throw notFound("Part not found");
  const warehouse = await prisma.warehouse.findUnique({ where: { id: input.warehouseId } });
  if (!warehouse) throw notFound("Warehouse not found");
  const updated = await prisma.$transaction(async (tx) => {
    const stock = await tx.partStock.findUnique({
      where: { partId_warehouseId: { partId, warehouseId: input.warehouseId } },
    });
    const newOnHand = (stock?.onHand ?? 0) + input.quantityDelta;
    if (newOnHand < 0) throw conflict("Part stock adjustment would drive on-hand negative");
    const row = stock
      ? await tx.partStock.update({ where: { id: stock.id }, data: { onHand: newOnHand } })
      : await tx.partStock.create({
          data: { partId, warehouseId: input.warehouseId, onHand: newOnHand },
        });
    await tx.partMovement.create({
      data: {
        partId,
        quantity: input.quantityDelta,
        reason: input.reason ?? "MANUAL_ADJUSTMENT",
        sourceId: row.id,
      },
    });
    return row;
  });
  await audit(actorId, "quality.part.stock", "PartStock", updated.id, {
    partId,
    quantityDelta: String(input.quantityDelta),
  }, requestId);
  return updated;
}

// ---------- Admin reads: inspection detail / results / review, repairs list (Bug H) ----------

export async function getInspection(id: string) {
  const row = await prisma.deviceInspection.findUnique({ where: { id }, include: inspectionDetailInclude });
  if (!row) throw notFound("Inspection not found");
  return row;
}

export async function listInspectionResults(id: string) {
  const inspection = await prisma.deviceInspection.findUnique({ where: { id }, select: { id: true } });
  if (!inspection) throw notFound("Inspection not found");
  return prisma.inspectionResult.findMany({
    where: { inspectionId: id },
    include: { item: { select: { key: true, label: true, type: true, required: true } } },
    orderBy: { createdAt: "asc" },
  });
}

/** Read-only QC decision view: the inspection + its results/defects, the
 * latest QC approval, and a pass/fail summary. No state change. */
export async function getInspectionReview(id: string) {
  const inspection = await getInspection(id);
  const pass = inspection.results.filter((r) => r.outcome === "PASS").length;
  const fail = inspection.results.filter((r) => r.outcome === "FAIL").length;
  const na = inspection.results.filter((r) => r.outcome === "NA").length;
  const latestApproval = inspection.approvals[0] ?? null;
  return {
    inspection,
    summary: { total: inspection.results.length, pass, fail, na, defects: inspection.defects.length },
    latestApproval,
    canApprove: inspection.status === "PASS" || inspection.status === "FAIL",
  };
}

export async function listRepairs(
  filters: { status?: string; unitId?: string },
  sort: { field: string; dir: "asc" | "desc" },
  limit: number,
  offset: number,
) {
  const where: Prisma.RepairJobWhereInput = {
    ...(filters.status ? { status: filters.status as Prisma.RepairJobWhereInput["status"] } : {}),
    ...(filters.unitId ? { unitId: filters.unitId } : {}),
  };
  const orderBy = (
    sort.field === "status"
      ? { status: sort.dir }
      : { createdAt: sort.dir }
  ) as Prisma.RepairJobOrderByWithRelationInput;
  const [total, rows] = await Promise.all([
    prisma.repairJob.count({ where }),
    prisma.repairJob.findMany({
      where,
      include: {
        unit: { include: { variant: { include: { model: { select: { name: true, slug: true } } } } } },
        _count: { select: { tasks: true, partUsages: true } },
      },
      orderBy: [orderBy, { id: "desc" }],
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export type { Tx };

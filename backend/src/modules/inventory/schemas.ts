import { z } from "zod";

/** Money arrives from JSON as an integer number or a digit string; stored as bigint paisa. */
export const moneyMinorSchema = z
  .union([z.number().int(), z.string().regex(/^-?\d+$/)])
  .transform((v) => BigInt(v));

export const nonNegativeMoneySchema = moneyMinorSchema.refine((v) => v >= 0n, {
  message: "must be >= 0",
});

export const uuidSchema = z.string().uuid();

export const unitStatusSchema = z.enum([
  "RECEIVED",
  "QUARANTINE",
  "INSPECTION",
  "REPAIR",
  "REINSPECTION",
  "QC_APPROVED",
  "AVAILABLE",
  "RESERVED",
  "ALLOCATED",
  "DISPATCHED",
  "SOLD",
  "DAMAGED",
  "SUPPLIER_RETURNED",
  "RETIRED",
]);

export const movementReasonSchema = z.enum([
  "RECEIPT",
  "SALE",
  "RESERVATION",
  "ALLOCATION",
  "DISPATCH",
  "RETURN",
  "ADJUSTMENT",
  "TRANSFER_IN",
  "TRANSFER_OUT",
  "COUNT",
  "REPAIR",
  "DAMAGE",
  "QC_HOLD",
]);

function exactlyOneUnitOrBatch(v: { unitId?: string; batchId?: string }): boolean {
  return Boolean(v.unitId) !== Boolean(v.batchId);
}

const unitOrBatchRefine = { message: "exactly one of unitId or batchId is required" } as const;

// ---------- Units ----------
export const createUnitSchema = z.object({
  variantId: uuidSchema,
  internalCode: z.string().min(1).max(100),
  conditionId: uuidSchema,
  warehouseId: uuidSchema,
  binId: uuidSchema.nullable().optional(),
  receivedCost: nonNegativeMoneySchema,
  currency: z.string().length(3).optional(),
  identifiers: z
    .array(
      z.object({
        type: z.string().min(1).max(20),
        issuer: z.string().max(100).optional(),
        value: z.string().min(1).max(200),
      }),
    )
    .optional(),
});

export const updateUnitStatusSchema = z.object({
  toStatus: unitStatusSchema,
  reason: z.string().min(1).max(1000),
});

export const updateUnitSchema = z.object({
  internalCode: z.string().min(1).max(100).optional(),
  conditionId: uuidSchema.optional(),
  binId: uuidSchema.nullable().optional(),
});

// ---------- Batches / balances / movements ----------
export const createBatchSchema = z.object({
  variantId: uuidSchema,
  conditionId: uuidSchema,
  batchCode: z.string().min(1).max(100),
  unitCost: nonNegativeMoneySchema,
  currency: z.string().length(3).optional(),
  receiptLineId: uuidSchema.nullable().optional(),
});

// ---------- Counts ----------
export const createCountSchema = z.object({
  warehouseId: uuidSchema,
  lines: z
    .array(
      z
        .object({
          unitId: uuidSchema.optional(),
          batchId: uuidSchema.optional(),
          countedQty: z.number().int().min(0),
        })
        .refine(exactlyOneUnitOrBatch, unitOrBatchRefine),
    )
    .min(1),
});

// ---------- Adjustments ----------
export const createAdjustmentSchema = z
  .object({
    unitId: uuidSchema.optional(),
    batchId: uuidSchema.optional(),
    warehouseId: uuidSchema,
    quantityDelta: z.number().int().refine((v) => v !== 0, { message: "quantityDelta must not be 0" }),
    reason: z.string().min(1).max(1000),
    evidenceIds: z.array(z.string()).optional(),
  })
  .refine((v) => Boolean(v.unitId) !== Boolean(v.batchId), {
    message: "exactly one of unitId or batchId is required",
  });

export const rejectAdjustmentSchema = z.object({
  reason: z.string().min(1).max(1000).optional(),
});

// ---------- Transfers ----------
export const createTransferSchema = z
  .object({
    sourceWarehouseId: uuidSchema,
    destinationWarehouseId: uuidSchema,
    lines: z
      .array(
        z
          .object({
            unitId: uuidSchema.optional(),
            batchId: uuidSchema.optional(),
            quantity: z.number().int().min(1).default(1),
          })
          .refine(exactlyOneUnitOrBatch, unitOrBatchRefine),
      )
      .min(1),
  })
  .refine((v) => v.sourceWarehouseId !== v.destinationWarehouseId, {
    message: "source and destination warehouses must differ",
  });

// ---------- Warehouses / bins ----------
export const createWarehouseSchema = z.object({
  code: z.string().min(1).max(50).regex(/^[A-Z0-9_-]+$/i, "code must be alphanumeric"),
  name: z.string().min(1).max(200),
  address: z.string().max(1000).optional(),
  status: z.string().max(50).optional(),
});

export const updateWarehouseSchema = z.object({
  code: z.string().min(1).max(50).regex(/^[A-Z0-9_-]+$/i, "code must be alphanumeric").optional(),
  name: z.string().min(1).max(200).optional(),
  address: z.string().max(1000).nullable().optional(),
  status: z.string().max(50).optional(),
});

export const createBinSchema = z.object({
  code: z.string().min(1).max(100),
});

export type CreateUnitInput = z.infer<typeof createUnitSchema>;
export type UpdateUnitStatusInput = z.infer<typeof updateUnitStatusSchema>;
export type UpdateUnitInput = z.infer<typeof updateUnitSchema>;
export type CreateBatchInput = z.infer<typeof createBatchSchema>;
export type CreateCountInput = z.infer<typeof createCountSchema>;
export type CreateAdjustmentInput = z.infer<typeof createAdjustmentSchema>;
export type CreateTransferInput = z.infer<typeof createTransferSchema>;
export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;
export type UpdateWarehouseInput = z.infer<typeof updateWarehouseSchema>;
export type CreateBinInput = z.infer<typeof createBinSchema>;

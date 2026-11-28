import { z } from "zod";

/** Money arrives from JSON as an integer number or a digit string; stored as bigint paisa. */
export const moneyMinorSchema = z
  .union([z.number().int(), z.string().regex(/^-?\d+$/)])
  .transform((v) => BigInt(v));

export const nonNegativeMoneySchema = moneyMinorSchema.refine((v) => v >= 0n, {
  message: "must be >= 0",
});

export const uuidSchema = z.string().uuid();

// ---------- Inspection templates ----------
export const createInspectionTemplateSchema = z.object({
  categoryId: uuidSchema,
  name: z.string().min(1).max(200),
  status: z.string().max(50).optional(),
  items: z
    .array(
      z.object({
        key: z.string().min(1).max(100),
        label: z.string().min(1).max(300),
        type: z.enum(["PASS_FAIL", "MEASURE", "TEXT"]).optional(),
        required: z.boolean().optional(),
        passRule: z.record(z.string(), z.unknown()).optional(),
        sortOrder: z.number().int().optional(),
      }),
    )
    .min(1),
});

// ---------- Inspections ----------
export const createInspectionSchema = z
  .object({
    unitId: uuidSchema.optional(),
    batchId: uuidSchema.optional(),
    templateId: uuidSchema,
    technicianId: uuidSchema.nullable().optional(),
  })
  .refine((v) => Boolean(v.unitId) !== Boolean(v.batchId), {
    message: "exactly one of unitId or batchId is required",
  });

export const submitInspectionResultsSchema = z.object({
  results: z
    .array(
      z.object({
        itemId: uuidSchema,
        value: z.string().max(2000).nullable().optional(),
        outcome: z.enum(["PASS", "FAIL", "NA"]).nullable().optional(),
        notes: z.string().max(2000).nullable().optional(),
      }),
    )
    .min(1),
  defects: z
    .array(
      z.object({
        severity: z.enum(["MINOR", "MAJOR", "CRITICAL"]),
        description: z.string().min(1).max(2000),
        publicDisclosure: z.string().max(2000).optional(),
      }),
    )
    .optional(),
  mediaIds: z.array(uuidSchema).optional(),
  version: z.number().int().optional(),
});

export const approveInspectionSchema = z.object({
  grade: z.string().min(1).max(50),
  reason: z.string().max(1000).optional(),
  version: z.number().int().optional(),
});

// ---------- Repairs ----------
export const createRepairSchema = z.object({
  unitId: uuidSchema,
  assignedToId: uuidSchema.nullable().optional(),
  diagnosis: z.string().max(5000).optional(),
});

export const diagnoseRepairSchema = z.object({
  diagnosis: z.string().min(1).max(5000),
  assignedToId: uuidSchema.nullable().optional(),
});

export const approveRepairSchema = z.object({
  estimateMinor: nonNegativeMoneySchema,
  reason: z.string().max(1000).optional(),
});

export const addRepairPartSchema = z.object({
  partId: uuidSchema,
  quantity: z.number().int().min(1),
  version: z.number().int().optional(),
});

// ---------- Parts ----------
export const createPartSchema = z.object({
  sku: z.string().min(1).max(100),
  name: z.string().min(1).max(200),
  unitCost: nonNegativeMoneySchema.optional(),
});

export const updatePartSchema = z.object({
  sku: z.string().min(1).max(100).optional(),
  name: z.string().min(1).max(200).optional(),
  unitCost: nonNegativeMoneySchema.optional(),
});

export const adjustPartStockSchema = z.object({
  warehouseId: uuidSchema,
  quantityDelta: z.number().int().refine((v) => v !== 0, { message: "quantityDelta must not be 0" }),
  reason: z.string().max(500).optional(),
});

export type CreateInspectionTemplateInput = z.infer<typeof createInspectionTemplateSchema>;
export type CreateInspectionInput = z.infer<typeof createInspectionSchema>;
export type SubmitInspectionResultsInput = z.infer<typeof submitInspectionResultsSchema>;
export type ApproveInspectionInput = z.infer<typeof approveInspectionSchema>;
export type CreateRepairInput = z.infer<typeof createRepairSchema>;
export type DiagnoseRepairInput = z.infer<typeof diagnoseRepairSchema>;
export type ApproveRepairInput = z.infer<typeof approveRepairSchema>;
export type AddRepairPartInput = z.infer<typeof addRepairPartSchema>;
export type CreatePartInput = z.infer<typeof createPartSchema>;
export type UpdatePartInput = z.infer<typeof updatePartSchema>;
export type AdjustPartStockInput = z.infer<typeof adjustPartStockSchema>;

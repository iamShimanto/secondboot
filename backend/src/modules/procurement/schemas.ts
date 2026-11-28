import { z } from "zod";

/** Money arrives from JSON as an integer number or a digit string; stored as bigint paisa. */
export const moneyMinorSchema = z
  .union([z.number().int(), z.string().regex(/^-?\d+$/)])
  .transform((v) => BigInt(v));

export const nonNegativeMoneySchema = moneyMinorSchema.refine((v) => v >= 0n, {
  message: "must be >= 0",
});

export const uuidSchema = z.string().uuid();

const identifierSchema = z.union([
  z.string().min(1),
  z.object({
    type: z.string().min(1).max(20),
    value: z.string().min(1).max(200),
    issuer: z.string().max(100).optional(),
  }),
]);

// ---------- Suppliers ----------
export const createSupplierSchema = z.object({
  name: z.string().min(1).max(200),
  contactName: z.string().max(200).optional(),
  phone: z.string().max(50).optional(),
  email: z.string().email().max(200).optional(),
  address: z.string().max(1000).optional(),
  status: z.string().max(50).optional(),
  terms: z.record(z.string(), z.unknown()).optional(),
});

export const updateSupplierSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  contactName: z.string().max(200).nullable().optional(),
  phone: z.string().max(50).nullable().optional(),
  email: z.string().email().max(200).nullable().optional(),
  address: z.string().max(1000).nullable().optional(),
  status: z.string().max(50).optional(),
  terms: z.record(z.string(), z.unknown()).nullable().optional(),
});

// ---------- Purchase orders ----------
export const createPurchaseOrderSchema = z.object({
  supplierId: uuidSchema,
  warehouseId: uuidSchema,
  currency: z.string().length(3).optional(),
  lines: z
    .array(
      z.object({
        variantId: uuidSchema,
        conditionId: uuidSchema.nullable().optional(),
        orderedQty: z.number().int().min(1),
        unitCost: nonNegativeMoneySchema,
      }),
    )
    .min(1),
});

export const updatePurchaseOrderSchema = z.object({
  supplierId: uuidSchema.optional(),
  warehouseId: uuidSchema.optional(),
  currency: z.string().length(3).optional(),
  lines: z
    .array(
      z.object({
        variantId: uuidSchema,
        conditionId: uuidSchema.nullable().optional(),
        orderedQty: z.number().int().min(1),
        unitCost: nonNegativeMoneySchema,
      }),
    )
    .min(1)
    .optional(),
});

export const approvePurchaseOrderSchema = z.object({
  reason: z.string().max(1000).optional(),
});

export const receivePurchaseOrderSchema = z.object({
  version: z.number().int(),
  warehouseId: uuidSchema,
  lines: z
    .array(
      z.object({
        purchaseOrderLineId: uuidSchema,
        quantity: z.number().int().min(1),
        identifiers: z.array(identifierSchema).optional(),
        batchCode: z.string().min(1).max(100).optional(),
      }),
    )
    .min(1),
});

// ---------- Supplier returns / payments ----------
export const createSupplierReturnSchema = z.object({
  supplierId: uuidSchema,
  receiptId: uuidSchema.nullable().optional(),
  reason: z.string().max(1000).optional(),
  lines: z
    .array(
      z
        .object({
          unitId: uuidSchema.optional(),
          batchId: uuidSchema.optional(),
          quantity: z.number().int().min(1).default(1),
          amountMinor: nonNegativeMoneySchema,
        })
        .refine((v) => Boolean(v.unitId) !== Boolean(v.batchId), {
          message: "exactly one of unitId or batchId is required per line",
        }),
    )
    .min(1),
});

export const createSupplierPaymentSchema = z.object({
  supplierId: uuidSchema,
  poId: uuidSchema.nullable().optional(),
  amountMinor: nonNegativeMoneySchema,
  method: z.string().max(100).optional(),
  reference: z.string().max(200).optional(),
  paidAt: z.coerce.date().optional(),
  allocations: z
    .array(
      z.object({
        poId: uuidSchema,
        amountMinor: nonNegativeMoneySchema,
      }),
    )
    .optional(),
});

export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;
export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;
export type UpdatePurchaseOrderInput = z.infer<typeof updatePurchaseOrderSchema>;
export type ApprovePurchaseOrderInput = z.infer<typeof approvePurchaseOrderSchema>;
export type ReceivePurchaseOrderInput = z.infer<typeof receivePurchaseOrderSchema>;
export type CreateSupplierReturnInput = z.infer<typeof createSupplierReturnSchema>;
export type CreateSupplierPaymentInput = z.infer<typeof createSupplierPaymentSchema>;

import { z } from "zod";

// Money input: integer paisa as a number or a digit string. Never a float.
export const paisaSchema = z
  .union([z.number().int(), z.string().regex(/^\d+$/, "must be an integer number of paisa")])
  .transform((v) => BigInt(v));

export const discountTypeSchema = z.enum(["PERCENT", "FIXED"]);

/**
 * Discount value rules, enforced against the (already BigInt-transformed) value:
 * PERCENT must be 1..100, FIXED is paisa and must be >= 0.
 */
function discountValueRule<T extends { discountType?: "PERCENT" | "FIXED"; discountValue?: bigint }>(obj: T): boolean {
  if (obj.discountType === undefined || obj.discountValue === undefined) return true;
  if (obj.discountType === "PERCENT") return obj.discountValue >= 1n && obj.discountValue <= 100n;
  return obj.discountValue >= 0n;
}

const discountFields = {
  discountType: discountTypeSchema,
  discountValue: paisaSchema,
  minSpendMinor: paisaSchema.optional(),
  maxDiscountMinor: paisaSchema.optional(),
};

export const promotionCreateSchema = z
  .object({
    code: z.string().trim().min(1).max(100).optional(),
    title: z.string().trim().min(1).max(300),
    description: z.string().trim().max(2000).optional(),
    ...discountFields,
    startsAt: z.string().datetime().optional(),
    endsAt: z.string().datetime().optional(),
    usageLimit: z.number().int().positive().optional(),
  })
  .refine(discountValueRule, { message: "discountValue for PERCENT must be 1..100; for FIXED it must be >= 0 paisa" });

export const promotionPatchSchema = z
  .object({
    code: z.string().trim().min(1).max(100).nullable().optional(),
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    discountType: discountTypeSchema.optional(),
    discountValue: paisaSchema.optional(),
    minSpendMinor: paisaSchema.optional(),
    maxDiscountMinor: paisaSchema.nullable().optional(),
    startsAt: z.string().datetime().nullable().optional(),
    endsAt: z.string().datetime().nullable().optional(),
    usageLimit: z.number().int().positive().nullable().optional(),
  })
  .refine(discountValueRule, { message: "discountValue for PERCENT must be 1..100; for FIXED it must be >= 0 paisa" });

export const promotionScheduleSchema = z.object({
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
});

export const couponCreateSchema = z
  .object({
    code: z.string().trim().min(1).max(100),
    promotionId: z.string().uuid().optional(),
    ...discountFields,
    startsAt: z.string().datetime().optional(),
    endsAt: z.string().datetime().optional(),
    usageLimit: z.number().int().positive().optional(),
    perCustomerLimit: z.number().int().positive().optional(),
  })
  .refine(discountValueRule, { message: "discountValue for PERCENT must be 1..100; for FIXED it must be >= 0 paisa" });

export const couponPatchSchema = z
  .object({
    discountType: discountTypeSchema.optional(),
    discountValue: paisaSchema.optional(),
    minSpendMinor: paisaSchema.optional(),
    maxDiscountMinor: paisaSchema.nullable().optional(),
    startsAt: z.string().datetime().nullable().optional(),
    endsAt: z.string().datetime().nullable().optional(),
    usageLimit: z.number().int().positive().nullable().optional(),
    perCustomerLimit: z.number().int().positive().nullable().optional(),
  })
  .refine(discountValueRule, { message: "discountValue for PERCENT must be 1..100; for FIXED it must be >= 0 paisa" });

export type PromotionCreateInput = z.infer<typeof promotionCreateSchema>;
export type PromotionPatchInput = z.infer<typeof promotionPatchSchema>;
export type PromotionScheduleInput = z.infer<typeof promotionScheduleSchema>;
export type CouponCreateInput = z.infer<typeof couponCreateSchema>;
export type CouponPatchInput = z.infer<typeof couponPatchSchema>;

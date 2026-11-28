// Shared catalog DTOs for the frontend.
// Mirrors src/modules/catalog/schemas.ts — no DB imports, Zod only.

import { z } from "zod";

/** Money arrives from JSON as an integer number or a digit string; stored as bigint paisa. */
export const moneyMinorSchema = z
  .union([z.number().int(), z.string().regex(/^-?\d+$/)])
  .transform((v) => BigInt(v));

export const nonNegativeMoneySchema = moneyMinorSchema.refine((v) => v >= 0n, {
  message: "must be >= 0",
});

export const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "invalid slug");
export const uuidSchema = z.string().uuid();

export const attributeTypeSchema = z.enum([
  "TEXT",
  "INTEGER",
  "DECIMAL",
  "BOOLEAN",
  "DATE",
  "SINGLE_SELECT",
  "MULTI_SELECT",
  "RANGE",
  "MEASUREMENT",
]);

export const attributeLevelSchema = z.enum(["MODEL", "VARIANT", "UNIT"]);
export const trackingModeSchema = z.enum(["SERIALIZED", "QUANTITY"]);
export const variantStatusSchema = z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]);
export const categoryStatusSchema = z.enum(["ACTIVE", "ARCHIVED"]);

// ---------- Categories ----------
export const createCategorySchema = z.object({
  slug: slugSchema,
  title: z.string().min(1).max(200),
  description: z.string().max(5000).optional(),
  imageKey: z.string().max(500).optional(),
  parentId: uuidSchema.nullable().optional(),
  sortOrder: z.number().int().default(0),
  seoTitle: z.string().max(200).optional(),
  seoDescription: z.string().max(500).optional(),
});

export const updateCategorySchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(5000).nullable().optional(),
  imageKey: z.string().max(500).nullable().optional(),
  parentId: uuidSchema.nullable().optional(),
  sortOrder: z.number().int().optional(),
  seoTitle: z.string().max(200).nullable().optional(),
  seoDescription: z.string().max(500).nullable().optional(),
  status: categoryStatusSchema.optional(),
});

// ---------- Listings ----------
export const createListingSchema = z.object({
  variantId: uuidSchema,
  unitId: uuidSchema.nullable().optional(),
  conditionId: uuidSchema,
  slug: slugSchema.optional(),
  title: z.string().min(1).max(300),
  description: z.string().max(20000).optional(),
  priceMinor: nonNegativeMoneySchema,
  compareAtMinor: nonNegativeMoneySchema.optional(),
  currency: z.string().length(3).optional(),
  warrantyPolicyVersionId: uuidSchema.nullable().optional(),
});

export const updateListingSchema = z.object({
  version: z.number().int(),
  title: z.string().min(1).max(300).optional(),
  description: z.string().max(20000).nullable().optional(),
  priceMinor: nonNegativeMoneySchema.optional(),
  compareAtMinor: nonNegativeMoneySchema.nullable().optional(),
  status: z.enum(["DRAFT", "READY"]).optional(),
  reason: z.string().max(500).optional(),
  warrantyPolicyVersionId: uuidSchema.nullable().optional(),
});

export const publicProductsQuerySchema = z.object({
  category: z.string().min(1).optional(),
  brand: z.string().min(1).optional(),
  condition: z.string().min(1).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  sort: z.enum(["price-asc", "price-desc", "newest"]).optional(),
});

export const searchQuerySchema = z.object({
  q: z.string().min(1).max(200),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type CreateListingInput = z.infer<typeof createListingSchema>;
export type UpdateListingInput = z.infer<typeof updateListingSchema>;
export type PublicProductsQueryInput = z.infer<typeof publicProductsQuerySchema>;
export type SearchQueryInput = z.infer<typeof searchQuerySchema>;

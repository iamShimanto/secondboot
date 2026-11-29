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
  slug: slugSchema.optional(),
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(5000).nullable().optional(),
  imageKey: z.string().max(500).nullable().optional(),
  parentId: uuidSchema.nullable().optional(),
  sortOrder: z.number().int().optional(),
  seoTitle: z.string().max(200).nullable().optional(),
  seoDescription: z.string().max(500).nullable().optional(),
  status: categoryStatusSchema.optional(),
});

// ---------- Brands ----------
export const createBrandSchema = z.object({
  slug: slugSchema,
  name: z.string().min(1).max(200),
  description: z.string().max(5000).optional(),
  logoKey: z.string().max(500).optional(),
});

export const updateBrandSchema = z.object({
  slug: slugSchema.optional(),
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(5000).nullable().optional(),
  logoKey: z.string().max(500).nullable().optional(),
});

// ---------- Models / Variants ----------
export const createModelSchema = z.object({
  brandId: uuidSchema,
  categoryId: uuidSchema,
  slug: slugSchema,
  name: z.string().min(1).max(200),
  description: z.string().max(5000).optional(),
  status: variantStatusSchema.optional(),
});

export const updateModelSchema = z.object({
  brandId: uuidSchema.optional(),
  categoryId: uuidSchema.optional(),
  slug: slugSchema.optional(),
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(5000).nullable().optional(),
  status: variantStatusSchema.optional(),
});

export const createVariantSchema = z.object({
  modelId: uuidSchema,
  sku: z.string().min(1).max(100),
  name: z.string().min(1).max(200),
  trackingMode: trackingModeSchema,
  status: variantStatusSchema.optional(),
});

export const updateVariantSchema = z.object({
  sku: z.string().min(1).max(100).optional(),
  name: z.string().min(1).max(200).optional(),
  trackingMode: trackingModeSchema.optional(),
  status: variantStatusSchema.optional(),
});

// ---------- Attributes ----------
export const createAttributeSchema = z.object({
  key: z.string().min(1).max(100).regex(/^[a-z0-9_]+$/, "key must be lowercase snake_case"),
  label: z.string().min(1).max(200),
  type: attributeTypeSchema,
  unit: z.string().max(50).optional(),
  required: z.boolean().optional(),
  filterable: z.boolean().optional(),
  searchable: z.boolean().optional(),
  comparable: z.boolean().optional(),
  validation: z.record(z.string(), z.unknown()).optional(),
  sortOrder: z.number().int().optional(),
  groupId: uuidSchema.nullable().optional(),
  options: z
    .array(z.object({ value: z.string().min(1), label: z.string().min(1), sortOrder: z.number().int().optional() }))
    .optional(),
});

export const createAttributeGroupSchema = z.object({
  name: z.string().min(1).max(200),
  sortOrder: z.number().int().optional(),
});

export const updateAttributeSchema = z.object({
  key: z.string().min(1).max(100).regex(/^[a-z0-9_]+$/, "key must be lowercase snake_case").optional(),
  label: z.string().min(1).max(200).optional(),
  type: attributeTypeSchema.optional(),
  unit: z.string().max(50).nullable().optional(),
  required: z.boolean().optional(),
  filterable: z.boolean().optional(),
  searchable: z.boolean().optional(),
  comparable: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  groupId: uuidSchema.nullable().optional(),
});

export const assignCategoryAttributesSchema = z.object({
  attributes: z
    .array(
      z.object({
        attributeId: uuidSchema,
        level: attributeLevelSchema,
        required: z.boolean().optional(),
        filterable: z.boolean().optional(),
        searchable: z.boolean().optional(),
        comparable: z.boolean().optional(),
        sortOrder: z.number().int().optional(),
      }),
    )
    .min(1),
});

// ---------- Conditions ----------
export const createConditionSchema = z.object({
  code: slugSchema,
  label: z.string().min(1).max(200),
  grade: z.string().max(50).optional(),
  description: z.string().max(2000).optional(),
  active: z.boolean().optional(),
});

// ---------- Typed attribute values ----------
export const setAttributeValuesSchema = z.object({
  values: z.record(z.string(), z.unknown()),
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
  status: z.enum(["DRAFT", "READY", "PUBLISHED", "UNPUBLISHED"]).optional(),
  reason: z.string().max(500).optional(),
  warrantyPolicyVersionId: uuidSchema.nullable().optional(),
});

// ---------- Compatibility / Bundles ----------
export const createCompatibilitySchema = z.object({
  variantId: uuidSchema,
  compatibleVariantId: uuidSchema,
  note: z.string().max(1000).optional(),
});

export const createBundleSchema = z.object({
  name: z.string().min(1).max(200),
  slug: slugSchema.optional(),
  description: z.string().max(5000).optional(),
  status: z.enum(["DRAFT", "SCHEDULED", "PUBLISHED", "ARCHIVED"]).optional(),
  items: z
    .array(z.object({ variantId: uuidSchema, quantity: z.number().int().min(1).max(100) }))
    .min(1),
});

// ---------- Public queries ----------
export const publicProductsQuerySchema = z.object({
  category: z.string().min(1).optional(),
  brand: z.string().min(1).optional(),
  condition: z.string().min(1).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  sort: z.enum(["price-asc", "price-desc", "newest"]).optional(),
});

export const searchQuerySchema = z.object({
  // Browsers/proxies may repeat `q` (?q=A54&…&q=A54); Express parses that as
  // an array. Take the first value instead of 422ing on a duplicate param.
  q: z.preprocess(
    (v) => (Array.isArray(v) ? v[0] : v),
    z.string().min(1).max(200),
  ),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type CreateBrandInput = z.infer<typeof createBrandSchema>;
export type UpdateBrandInput = z.infer<typeof updateBrandSchema>;
export type CreateModelInput = z.infer<typeof createModelSchema>;
export type UpdateModelInput = z.infer<typeof updateModelSchema>;
export type CreateVariantInput = z.infer<typeof createVariantSchema>;
export type UpdateVariantInput = z.infer<typeof updateVariantSchema>;
export type CreateAttributeInput = z.infer<typeof createAttributeSchema>;
export type UpdateAttributeInput = z.infer<typeof updateAttributeSchema>;
export type CreateAttributeGroupInput = z.infer<typeof createAttributeGroupSchema>;
export type AssignCategoryAttributesInput = z.infer<typeof assignCategoryAttributesSchema>;
export type CreateConditionInput = z.infer<typeof createConditionSchema>;
export type SetAttributeValuesInput = z.infer<typeof setAttributeValuesSchema>;
export type CreateListingInput = z.infer<typeof createListingSchema>;
export type UpdateListingInput = z.infer<typeof updateListingSchema>;
export type CreateCompatibilityInput = z.infer<typeof createCompatibilitySchema>;
export type CreateBundleInput = z.infer<typeof createBundleSchema>;
export type PublicProductsQuery = z.infer<typeof publicProductsQuerySchema>;

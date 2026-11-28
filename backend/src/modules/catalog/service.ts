import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import type {
  AttributeDefinition,
  Category,
  CategoryStatus,
  ProductListing,
} from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { auditLog } from "../../lib/audit";
import { conflict, notFound, unprocessable } from "../../lib/http";
import { percentOf } from "../../lib/money";
import { LISTING_TRANSITIONS, assertTransition } from "../../lib/stateMachines";
import { validateAttributes } from "../../lib/validate";
import type {
  AssignCategoryAttributesInput,
  CreateAttributeGroupInput,
  CreateAttributeInput,
  CreateBrandInput,
  CreateBundleInput,
  CreateCategoryInput,
  CreateCompatibilityInput,
  CreateConditionInput,
  CreateListingInput,
  CreateModelInput,
  CreateVariantInput,
  PublicProductsQuery,
  UpdateAttributeInput,
  UpdateBrandInput,
  UpdateCategoryInput,
  UpdateListingInput,
  UpdateModelInput,
  UpdateVariantInput,
} from "./schemas";

type Tx = Prisma.TransactionClient;

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return base || "item";
}

function randomSuffix(bytes = 3): string {
  return randomBytes(bytes).toString("hex");
}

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

// ---------- Categories ----------

export type CategoryNode = Category & { children: CategoryNode[] };

export async function listCategoryTree(status?: CategoryStatus): Promise<CategoryNode[]> {
  const rows = await prisma.category.findMany({
    where: status ? { status } : {},
    orderBy: [{ sortOrder: "asc" }, { title: "asc" }],
  });
  const byId = new Map<string, CategoryNode>();
  const roots: CategoryNode[] = [];
  for (const row of rows) byId.set(row.id, { ...row, children: [] });
  for (const row of rows) {
    const node = byId.get(row.id);
    if (!node) continue;
    if (row.parentId && byId.has(row.parentId)) {
      const parent: CategoryNode | undefined = byId.get(row.parentId);
      if (parent) parent.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

export async function listCategoriesFlat(parentId?: string | null, status?: CategoryStatus): Promise<Category[]> {
  return prisma.category.findMany({
    where: {
      ...(parentId !== undefined ? { parentId } : {}),
      ...(status ? { status } : {}),
    },
    orderBy: [{ sortOrder: "asc" }, { title: "asc" }],
  });
}

export async function getCategoryBySlug(slug: string): Promise<Category | null> {
  return prisma.category.findUnique({
    where: { slug },
    include: { children: { where: { status: "ACTIVE" }, orderBy: { sortOrder: "asc" } } },
  });
}

/** Walk the parent chain from `newParentId`; reject when it reaches `categoryId` (self/descendant) or loops. */
export async function assertNoCategoryCycle(
  db: Tx | typeof prisma,
  categoryId: string | null,
  newParentId: string | null,
): Promise<void> {
  if (!newParentId) return;
  if (categoryId && newParentId === categoryId) {
    throw unprocessable("A category cannot be its own parent");
  }
  const seen = new Set<string>();
  let current: string | null = newParentId;
  while (current) {
    if (categoryId && current === categoryId) {
      throw unprocessable("Parent would create a cycle: new parent is a descendant of this category");
    }
    if (seen.has(current)) throw unprocessable("Category parent chain contains a cycle");
    seen.add(current);
    const parent: { parentId: string | null } | null = await db.category.findUnique({
      where: { id: current },
      select: { parentId: true },
    });
    if (!parent) throw notFound("Parent category not found");
    current = parent.parentId;
  }
}

export async function createCategory(
  input: CreateCategoryInput,
  actorId: string | null,
  requestId?: string,
): Promise<Category> {
  if (input.parentId) await assertNoCategoryCycle(prisma, null, input.parentId);
  const created = await prisma.category.create({
    data: {
      slug: input.slug,
      title: input.title,
      description: input.description,
      imageKey: input.imageKey,
      parentId: input.parentId ?? null,
      sortOrder: input.sortOrder,
      seoTitle: input.seoTitle,
      seoDescription: input.seoDescription,
    },
  });
  await audit(actorId, "catalog.category.create", "Category", created.id, { slug: created.slug }, requestId);
  return created;
}

export async function updateCategory(
  id: string,
  input: UpdateCategoryInput,
  actorId: string | null,
  requestId?: string,
): Promise<Category> {
  const existing = await prisma.category.findUnique({ where: { id } });
  if (!existing) throw notFound("Category not found");
  if (input.parentId !== undefined) {
    await assertNoCategoryCycle(prisma, id, input.parentId);
  }
  const updated = await prisma.category.update({
    where: { id },
    data: {
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.imageKey !== undefined ? { imageKey: input.imageKey } : {}),
      ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      ...(input.seoTitle !== undefined ? { seoTitle: input.seoTitle } : {}),
      ...(input.seoDescription !== undefined ? { seoDescription: input.seoDescription } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
  });
  await audit(actorId, "catalog.category.update", "Category", id, { title: updated.title }, requestId);
  return updated;
}

export async function archiveCategory(id: string, actorId: string | null, requestId?: string): Promise<Category> {
  const existing = await prisma.category.findUnique({ where: { id } });
  if (!existing) throw notFound("Category not found");
  if (existing.status === "ARCHIVED") return existing;
  const updated = await prisma.category.update({ where: { id }, data: { status: "ARCHIVED" } });
  await audit(actorId, "catalog.category.archive", "Category", id, { status: "ARCHIVED" }, requestId);
  return updated;
}

// ---------- Brands ----------

export async function listBrands(): Promise<{ id: string; slug: string; name: string; description: string | null; logoKey: string | null }[]> {
  return prisma.brand.findMany({ orderBy: { name: "asc" } });
}

export async function createBrand(input: CreateBrandInput, actorId: string | null, requestId?: string) {
  const created = await prisma.brand.create({
    data: { slug: input.slug, name: input.name, description: input.description, logoKey: input.logoKey },
  });
  await audit(actorId, "catalog.brand.create", "Brand", created.id, { slug: created.slug }, requestId);
  return created;
}

export async function updateBrand(
  id: string,
  input: UpdateBrandInput,
  actorId: string | null,
  requestId?: string,
) {
  const existing = await prisma.brand.findUnique({ where: { id } });
  if (!existing) throw notFound("Brand not found");
  const updated = await prisma.brand.update({
    where: { id },
    data: {
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.logoKey !== undefined ? { logoKey: input.logoKey } : {}),
    },
  });
  await audit(actorId, "catalog.brand.update", "Brand", id, { slug: updated.slug }, requestId);
  return updated;
}

// ---------- Models / Variants ----------

export async function listModels(categoryId?: string, brandId?: string) {
  return prisma.productModel.findMany({
    where: {
      ...(categoryId ? { categoryId } : {}),
      ...(brandId ? { brandId } : {}),
    },
    include: { brand: true, category: { select: { id: true, slug: true, title: true } } },
    orderBy: { name: "asc" },
  });
}

export async function createModel(input: CreateModelInput, actorId: string | null, requestId?: string) {
  const [brand, category] = await Promise.all([
    prisma.brand.findUnique({ where: { id: input.brandId } }),
    prisma.category.findUnique({ where: { id: input.categoryId } }),
  ]);
  if (!brand) throw notFound("Brand not found");
  if (!category) throw notFound("Category not found");
  const created = await prisma.productModel.create({
    data: {
      brandId: input.brandId,
      categoryId: input.categoryId,
      slug: input.slug,
      name: input.name,
      description: input.description,
      status: input.status ?? "ACTIVE",
    },
  });
  await audit(actorId, "catalog.model.create", "ProductModel", created.id, { slug: created.slug }, requestId);
  return created;
}

export async function updateModel(
  id: string,
  input: UpdateModelInput,
  actorId: string | null,
  requestId?: string,
) {
  const existing = await prisma.productModel.findUnique({ where: { id } });
  if (!existing) throw notFound("Model not found");
  if (input.brandId !== undefined) {
    const brand = await prisma.brand.findUnique({ where: { id: input.brandId } });
    if (!brand) throw notFound("Brand not found");
  }
  if (input.categoryId !== undefined) {
    const category = await prisma.category.findUnique({ where: { id: input.categoryId } });
    if (!category) throw notFound("Category not found");
  }
  const updated = await prisma.productModel.update({
    where: { id },
    data: {
      ...(input.brandId !== undefined ? { brandId: input.brandId } : {}),
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
  });
  await audit(actorId, "catalog.model.update", "ProductModel", id, { slug: updated.slug }, requestId);
  return updated;
}

export async function listVariants(modelId?: string) {
  return prisma.productVariant.findMany({
    where: modelId ? { modelId } : {},
    include: { model: { select: { id: true, slug: true, name: true } } },
    orderBy: { name: "asc" },
  });
}

export async function createVariant(input: CreateVariantInput, actorId: string | null, requestId?: string) {
  const model = await prisma.productModel.findUnique({ where: { id: input.modelId } });
  if (!model) throw notFound("Model not found");
  const created = await prisma.productVariant.create({
    data: {
      modelId: input.modelId,
      sku: input.sku,
      name: input.name,
      trackingMode: input.trackingMode,
      status: input.status ?? "ACTIVE",
    },
  });
  await audit(actorId, "catalog.variant.create", "ProductVariant", created.id, { sku: created.sku }, requestId);
  return created;
}

export async function updateVariant(
  id: string,
  input: UpdateVariantInput,
  actorId: string | null,
  requestId?: string,
) {
  const existing = await prisma.productVariant.findUnique({ where: { id } });
  if (!existing) throw notFound("Variant not found");
  if (input.trackingMode !== undefined && input.trackingMode !== existing.trackingMode) {
    const [units, batches] = await Promise.all([
      prisma.inventoryUnit.count({ where: { variantId: id } }),
      prisma.stockBatch.count({ where: { variantId: id } }),
    ]);
    if (units > 0 || batches > 0) {
      throw conflict("trackingMode cannot change once stock exists for this variant");
    }
  }
  const updated = await prisma.productVariant.update({
    where: { id },
    data: {
      ...(input.sku !== undefined ? { sku: input.sku } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.trackingMode !== undefined ? { trackingMode: input.trackingMode } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      version: { increment: 1 },
    },
  });
  await audit(actorId, "catalog.variant.update", "ProductVariant", id, { sku: updated.sku }, requestId);
  return updated;
}

// ---------- Attributes ----------

export async function listAttributes() {
  return prisma.attributeDefinition.findMany({
    include: { group: true, options: { orderBy: { sortOrder: "asc" } } },
    orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
  });
}

export async function createAttribute(input: CreateAttributeInput, actorId: string | null, requestId?: string) {
  if (input.groupId) {
    const group = await prisma.attributeGroup.findUnique({ where: { id: input.groupId } });
    if (!group) throw notFound("Attribute group not found");
  }
  const created = await prisma.$transaction(async (tx) => {
    const attribute = await tx.attributeDefinition.create({
      data: {
        key: input.key,
        label: input.label,
        type: input.type,
        unit: input.unit,
        required: input.required ?? false,
        filterable: input.filterable ?? false,
        searchable: input.searchable ?? false,
        comparable: input.comparable ?? false,
        validation:
          input.validation !== undefined
            ? (input.validation as unknown as Prisma.InputJsonValue)
            : undefined,
        sortOrder: input.sortOrder ?? 0,
        groupId: input.groupId ?? null,
      },
    });
    if (input.options && input.options.length > 0) {
      await tx.attributeOption.createMany({
        data: input.options.map((o, i) => ({
          attributeId: attribute.id,
          value: o.value,
          label: o.label,
          sortOrder: o.sortOrder ?? i,
        })),
      });
    }
    return attribute;
  });
  await audit(actorId, "catalog.attribute.create", "AttributeDefinition", created.id, { key: created.key }, requestId);
  return created;
}

export async function updateAttribute(
  id: string,
  input: UpdateAttributeInput,
  actorId: string | null,
  requestId?: string,
) {
  const existing = await prisma.attributeDefinition.findUnique({ where: { id } });
  if (!existing) throw notFound("Attribute not found");
  if (input.groupId !== undefined && input.groupId !== null) {
    const group = await prisma.attributeGroup.findUnique({ where: { id: input.groupId } });
    if (!group) throw notFound("Attribute group not found");
  }
  const updated = await prisma.attributeDefinition.update({
    where: { id },
    data: {
      ...(input.key !== undefined ? { key: input.key } : {}),
      ...(input.label !== undefined ? { label: input.label } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.unit !== undefined ? { unit: input.unit } : {}),
      ...(input.required !== undefined ? { required: input.required } : {}),
      ...(input.filterable !== undefined ? { filterable: input.filterable } : {}),
      ...(input.searchable !== undefined ? { searchable: input.searchable } : {}),
      ...(input.comparable !== undefined ? { comparable: input.comparable } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      ...(input.groupId !== undefined ? { groupId: input.groupId } : {}),
    },
  });
  await audit(actorId, "catalog.attribute.update", "AttributeDefinition", id, { key: updated.key }, requestId);
  return updated;
}

export async function createAttributeGroup(input: CreateAttributeGroupInput, actorId: string | null, requestId?: string) {
  const created = await prisma.attributeGroup.create({
    data: { name: input.name, sortOrder: input.sortOrder ?? 0 },
  });
  await audit(actorId, "catalog.attribute-group.create", "AttributeGroup", created.id, { name: created.name }, requestId);
  return created;
}

export async function assignCategoryAttributes(
  categoryId: string,
  input: AssignCategoryAttributesInput,
  actorId: string | null,
  requestId?: string,
) {
  const category = await prisma.category.findUnique({ where: { id: categoryId } });
  if (!category) throw notFound("Category not found");
  const attributeIds = input.attributes.map((a) => a.attributeId);
  const found = await prisma.attributeDefinition.findMany({
    where: { id: { in: attributeIds } },
    select: { id: true },
  });
  if (found.length !== attributeIds.length) throw notFound("One or more attributes not found");
  const rows = await prisma.$transaction(async (tx) => {
    const created = [];
    for (const item of input.attributes) {
      const row = await tx.categoryAttribute.upsert({
        where: {
          categoryId_attributeId_level: {
            categoryId,
            attributeId: item.attributeId,
            level: item.level,
          },
        },
        update: {
          required: item.required ?? false,
          filterable: item.filterable ?? false,
          searchable: item.searchable ?? false,
          comparable: item.comparable ?? false,
          sortOrder: item.sortOrder ?? 0,
        },
        create: {
          categoryId,
          attributeId: item.attributeId,
          level: item.level,
          required: item.required ?? false,
          filterable: item.filterable ?? false,
          searchable: item.searchable ?? false,
          comparable: item.comparable ?? false,
          sortOrder: item.sortOrder ?? 0,
        },
      });
      created.push(row);
    }
    return created;
  });
  await audit(actorId, "catalog.category.attributes.assign", "Category", categoryId, {
    attributes: String(input.attributes.length),
  }, requestId);
  return rows;
}

// ---------- Conditions ----------

export async function listConditions(activeOnly: boolean) {
  return prisma.conditionDefinition.findMany({
    where: activeOnly ? { active: true } : {},
    orderBy: { label: "asc" },
  });
}

export async function createCondition(input: CreateConditionInput, actorId: string | null, requestId?: string) {
  const created = await prisma.conditionDefinition.create({
    data: {
      code: input.code,
      label: input.label,
      grade: input.grade,
      description: input.description,
      active: input.active ?? true,
    },
  });
  await audit(actorId, "catalog.condition.create", "ConditionDefinition", created.id, { code: created.code }, requestId);
  return created;
}

// ---------- Typed attribute values ----------

type AttributeValueSplit = {
  valueText: string | null;
  valueInt: bigint | null;
  valueDecimal: Prisma.Decimal | null;
  valueBool: boolean | null;
  valueDate: Date | null;
};

function splitAttributeValue(type: string, value: unknown): AttributeValueSplit {
  const empty: AttributeValueSplit = {
    valueText: null,
    valueInt: null,
    valueDecimal: null,
    valueBool: null,
    valueDate: null,
  };
  switch (type) {
    case "INTEGER":
      return { ...empty, valueInt: BigInt(Number(value)) };
    case "DECIMAL":
    case "MEASUREMENT":
      return { ...empty, valueDecimal: new Prisma.Decimal(String(value)) };
    case "BOOLEAN":
      return { ...empty, valueBool: value === true };
    case "DATE":
      return { ...empty, valueDate: new Date(String(value)) };
    case "MULTI_SELECT":
      return { ...empty, valueText: JSON.stringify(value) };
    default:
      return { ...empty, valueText: String(value) };
  }
}

function renderAttributeValue(row: {
  valueText: string | null;
  valueInt: bigint | null;
  valueDecimal: Prisma.Decimal | null;
  valueBool: boolean | null;
  valueDate: Date | null;
}): unknown {
  if (row.valueText !== null) return row.valueText;
  if (row.valueInt !== null) return row.valueInt.toString();
  if (row.valueDecimal !== null) return row.valueDecimal.toString();
  if (row.valueBool !== null) return row.valueBool;
  if (row.valueDate !== null) return row.valueDate.toISOString();
  return null;
}

async function categoryAttributeDefs(
  db: Tx | typeof prisma,
  categoryId: string,
  level: "MODEL" | "VARIANT" | "UNIT",
): Promise<{ key: string; type: string; required: boolean; validation?: unknown }[]> {
  const rows = await db.categoryAttribute.findMany({
    where: { categoryId, level },
    include: { attribute: { include: { options: true } } },
    orderBy: { sortOrder: "asc" },
  });
  return rows.map((ca) => {
    const validation = (ca.attribute.validation ?? {}) as Record<string, unknown>;
    const allowedValues =
      validation["allowedValues"] ??
      (ca.attribute.options.length > 0 ? ca.attribute.options.map((o) => o.value) : undefined);
    return {
      key: ca.attribute.key,
      type: ca.attribute.type,
      required: ca.required,
      validation: { ...validation, ...(allowedValues !== undefined ? { allowedValues } : {}) },
    };
  });
}

/** Validate `values` against the category defs for `level`; 422 on unknown keys or bad values. */
async function validateValuesAgainstCategory(
  db: Tx | typeof prisma,
  categoryId: string,
  level: "MODEL" | "VARIANT" | "UNIT",
  values: Record<string, unknown>,
): Promise<{ key: string; type: string }[]> {
  const defs = await categoryAttributeDefs(db, categoryId, level);
  const known = new Set(defs.map((d) => d.key));
  const unknownKeys = Object.keys(values).filter((k) => !known.has(k));
  if (unknownKeys.length > 0) {
    throw unprocessable(`Unknown attribute keys for this category (${level}): ${unknownKeys.join(", ")}`);
  }
  const errors = validateAttributes(values, defs);
  if (errors.length > 0) throw unprocessable(errors.join("; "));
  return defs
    .filter((d) => values[d.key] !== undefined && values[d.key] !== null && values[d.key] !== "")
    .map((d) => ({ key: d.key, type: d.type }));
}

export async function setModelAttributes(
  modelId: string,
  values: Record<string, unknown>,
  actorId: string | null,
  requestId?: string,
) {
  const model = await prisma.productModel.findUnique({ where: { id: modelId } });
  if (!model) throw notFound("Model not found");
  const rows = await prisma.$transaction(async (tx) => {
    const defs = await validateValuesAgainstCategory(tx, model.categoryId, "MODEL", values);
    const out = [];
    for (const def of defs) {
      const split = splitAttributeValue(def.type, values[def.key]);
      const row = await tx.modelAttributeValue.upsert({
        where: { modelId_attributeKey: { modelId, attributeKey: def.key } },
        update: { ...split },
        create: { modelId, attributeKey: def.key, ...split },
      });
      out.push(row);
    }
    return out;
  });
  await audit(actorId, "catalog.model.attributes.set", "ProductModel", modelId, {
    attributes: String(rows.length),
  }, requestId);
  return rows;
}

export async function setVariantAttributes(
  variantId: string,
  values: Record<string, unknown>,
  actorId: string | null,
  requestId?: string,
) {
  const variant = await prisma.productVariant.findUnique({
    where: { id: variantId },
    include: { model: true },
  });
  if (!variant) throw notFound("Variant not found");
  const rows = await prisma.$transaction(async (tx) => {
    const defs = await validateValuesAgainstCategory(tx, variant.model.categoryId, "VARIANT", values);
    const out = [];
    for (const def of defs) {
      const split = splitAttributeValue(def.type, values[def.key]);
      const row = await tx.variantAttributeValue.upsert({
        where: { variantId_attributeKey: { variantId, attributeKey: def.key } },
        update: { ...split },
        create: { variantId, attributeKey: def.key, ...split },
      });
      out.push(row);
    }
    return out;
  });
  await audit(actorId, "catalog.variant.attributes.set", "ProductVariant", variantId, {
    attributes: String(rows.length),
  }, requestId);
  return rows;
}

export async function setUnitAttributes(
  unitId: string,
  values: Record<string, unknown>,
  actorId: string | null,
  requestId?: string,
) {
  const unit = await prisma.inventoryUnit.findUnique({
    where: { id: unitId },
    include: { variant: { include: { model: true } } },
  });
  if (!unit) throw notFound("Unit not found");
  const rows = await prisma.$transaction(async (tx) => {
    const defs = await validateValuesAgainstCategory(tx, unit.variant.model.categoryId, "UNIT", values);
    const out = [];
    for (const def of defs) {
      const split = splitAttributeValue(def.type, values[def.key]);
      const row = await tx.unitAttributeValue.upsert({
        where: { unitId_attributeKey: { unitId, attributeKey: def.key } },
        update: { ...split },
        create: { unitId, attributeKey: def.key, ...split },
      });
      out.push(row);
    }
    return out;
  });
  await audit(actorId, "catalog.unit.attributes.set", "InventoryUnit", unitId, {
    attributes: String(rows.length),
  }, requestId);
  return rows;
}

// ---------- Public listings ----------

const publicListingInclude = {
  variant: { include: { model: { include: { brand: true, category: true } } } },
  condition: true,
  media: { include: { mediaAsset: true }, where: { isPrimary: true }, take: 1 },
} satisfies Prisma.ProductListingInclude;

type PublicListing = Prisma.ProductListingGetPayload<{ include: typeof publicListingInclude }>;

function toPublicProduct(listing: PublicListing) {
  const primary = listing.media[0];
  return {
    id: listing.id,
    slug: listing.slug,
    title: listing.title,
    priceMinor: listing.priceMinor,
    compareAtMinor: listing.compareAtMinor,
    currency: listing.currency,
    condition: { code: listing.condition.code, label: listing.condition.label, grade: listing.condition.grade },
    variant: { id: listing.variant.id, sku: listing.variant.sku, name: listing.variant.name, trackingMode: listing.variant.trackingMode },
    model: { id: listing.variant.model.id, slug: listing.variant.model.slug, name: listing.variant.model.name },
    brand: { id: listing.variant.model.brand.id, slug: listing.variant.model.brand.slug, name: listing.variant.model.brand.name },
    category: { id: listing.variant.model.category.id, slug: listing.variant.model.category.slug, title: listing.variant.model.category.title },
    primaryMediaKey: primary ? primary.mediaAsset.storageKey : null,
    publishAt: listing.publishAt,
  };
}

export async function listPublicProducts(query: PublicProductsQuery, limit: number, offset: number) {
  const where: Prisma.ProductListingWhereInput = { status: "PUBLISHED" };
  if (query.brand || query.category) {
    where.variant = {
      model: {
        ...(query.brand ? { brand: { slug: query.brand } } : {}),
        ...(query.category ? { category: { slug: query.category } } : {}),
      },
    };
  }
  if (query.condition) where.condition = { code: query.condition };
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    where.priceMinor = {
      ...(query.minPrice !== undefined ? { gte: BigInt(query.minPrice) } : {}),
      ...(query.maxPrice !== undefined ? { lte: BigInt(query.maxPrice) } : {}),
    };
  }
  const orderBy: Prisma.ProductListingOrderByWithRelationInput | Prisma.ProductListingOrderByWithRelationInput[] =
    query.sort === "price-asc"
      ? { priceMinor: "asc" }
      : query.sort === "price-desc"
        ? { priceMinor: "desc" }
        : [{ publishAt: "desc" }, { createdAt: "desc" }];
  const [total, rows] = await Promise.all([
    prisma.productListing.count({ where }),
    prisma.productListing.findMany({ where, include: publicListingInclude, orderBy, take: limit, skip: offset }),
  ]);
  return { rows: rows.map(toPublicProduct), total };
}

export async function searchPublicProducts(q: string, limit: number, offset: number) {
  const like = `%${q}%`;
  const ilikeWhere: Prisma.ProductListingWhereInput = {
    status: "PUBLISHED",
    OR: [
      { title: { contains: q, mode: "insensitive" } },
      { variant: { name: { contains: q, mode: "insensitive" } } },
      { variant: { model: { name: { contains: q, mode: "insensitive" } } } },
    ],
  };
  try {
    const ranked = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT l."id" AS "id"
      FROM "ProductListing" AS l
      JOIN "ProductVariant" AS v ON v."id" = l."variantId"
      JOIN "ProductModel" AS m ON m."id" = v."modelId"
      WHERE l."status" = 'PUBLISHED'
        AND (m."name" ILIKE ${like} OR v."name" ILIKE ${like} OR l."title" ILIKE ${like}
          OR similarity(m."name", ${q}) > 0.2 OR similarity(v."name", ${q}) > 0.2 OR similarity(l."title", ${q}) > 0.2)
      ORDER BY GREATEST(similarity(m."name", ${q}), similarity(v."name", ${q}), similarity(l."title", ${q})) DESC,
        l."createdAt" DESC
      LIMIT ${limit} OFFSET ${offset}`);
    const ids = ranked.map((r) => r.id);
    const [total, listings] = await Promise.all([
      prisma.productListing.count({ where: ilikeWhere }),
      ids.length > 0
        ? prisma.productListing.findMany({ where: { id: { in: ids } }, include: publicListingInclude })
        : Promise.resolve([] as PublicListing[]),
    ]);
    const byId = new Map(listings.map((l) => [l.id, l]));
    const ordered: PublicListing[] = [];
    for (const id of ids) {
      const row = byId.get(id);
      if (row) ordered.push(row);
    }
    return { rows: ordered.map(toPublicProduct), total };
  } catch {
    // pg_trgm unavailable (or similarity() fails): fall back to plain ILIKE.
    const [total, rows] = await Promise.all([
      prisma.productListing.count({ where: ilikeWhere }),
      prisma.productListing.findMany({
        where: ilikeWhere,
        include: publicListingInclude,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
      }),
    ]);
    return { rows: rows.map(toPublicProduct), total };
  }
}

const detailInclude = {
  variant: {
    include: {
      model: { include: { brand: true, category: true, attributeValues: true } },
      attributeValues: true,
    },
  },
  condition: true,
  media: { include: { mediaAsset: true }, orderBy: { sortOrder: "asc" } },
  warrantyPolicyVersion: true,
  unit: { include: { attributeValues: true } },
} satisfies Prisma.ProductListingInclude;

type DetailListing = Prisma.ProductListingGetPayload<{ include: typeof detailInclude }>;

async function toPublicDetail(listing: DetailListing) {
  const base = toPublicProduct({
    ...listing,
    media: listing.media.filter((m) => m.isPrimary).slice(0, 1),
  } as PublicListing);
  const valueRows: { attributeKey: string; valueText: string | null; valueInt: bigint | null; valueDecimal: Prisma.Decimal | null; valueBool: boolean | null; valueDate: Date | null }[] = [
    ...listing.variant.model.attributeValues,
    ...listing.variant.attributeValues,
    ...(listing.unit ? listing.unit.attributeValues : []),
  ];
  const keys = [...new Set(valueRows.map((r) => r.attributeKey))];
  const defs = await prisma.attributeDefinition.findMany({
    where: { key: { in: keys } },
    select: { key: true, label: true, type: true, unit: true },
  });
  const defByKey = new Map(defs.map((d) => [d.key, d]));
  const specs = valueRows.map((r) => {
    const def = defByKey.get(r.attributeKey);
    return {
      key: r.attributeKey,
      label: def?.label ?? r.attributeKey,
      type: def?.type ?? "TEXT",
      unit: def?.unit ?? null,
      value: renderAttributeValue(r),
    };
  });
  let stock: Record<string, unknown>;
  if (listing.variant.trackingMode === "SERIALIZED") {
    stock = {
      kind: "SERIALIZED",
      unitStatus: listing.unit ? listing.unit.status : null,
      available: listing.unit ? listing.unit.status === "AVAILABLE" : false,
    };
  } else {
    const balances = await prisma.inventoryBalance.findMany({
      where: { batch: { variantId: listing.variantId } },
      select: { onHand: true, reserved: true, allocated: true, unavailable: true },
    });
    const onHand = balances.reduce((a, b) => a + b.onHand, 0);
    const available = balances.reduce(
      (a, b) => a + Math.max(0, b.onHand - b.reserved - b.allocated - b.unavailable),
      0,
    );
    stock = { kind: "QUANTITY", onHand, available };
  }
  return {
    ...base,
    description: listing.description,
    media: listing.media.map((m) => ({
      storageKey: m.mediaAsset.storageKey,
      isPrimary: m.isPrimary,
      sortOrder: m.sortOrder,
    })),
    specs,
    warrantyPolicyVersion: listing.warrantyPolicyVersion
      ? {
          id: listing.warrantyPolicyVersion.id,
          version: listing.warrantyPolicyVersion.version,
          durationDays: listing.warrantyPolicyVersion.durationDays,
        }
      : null,
    stock,
  };
}

export async function getPublicProductBySlug(slug: string) {
  const listing = await prisma.productListing.findUnique({
    where: { slug },
    include: detailInclude,
  });
  if (!listing || listing.status !== "PUBLISHED") throw notFound("Product not found");
  return toPublicDetail(listing);
}

export async function getPublicOfferById(id: string) {
  const listing = await prisma.productListing.findUnique({
    where: { id },
    include: detailInclude,
  });
  if (!listing || listing.status !== "PUBLISHED") throw notFound("Offer not found");
  return toPublicDetail(listing);
}

// ---------- Public search suggestions ----------

export interface SearchSuggestion {
  type: "model" | "variant" | "brand";
  name: string;
  slug: string;
}

/**
 * Prefix suggestions from published model/variant/brand names only (never
 * serials, costs, or unpublished data). Prefix ILIKE matches first, with a
 * pg_trgm similarity fallback (> 0.25) so near-misses still suggest.
 * Falls back to plain ILIKE when pg_trgm is unavailable.
 */
export async function searchSuggestions(q: string, limit: number): Promise<SearchSuggestion[]> {
  const prefix = `${q}%`;
  try {
    const rows = await prisma.$queryRaw<Array<{ type: string; name: string; slug: string }>>(Prisma.sql`
      SELECT type, name, slug FROM (
        SELECT 'model' AS type, m."name" AS name, m."slug" AS slug,
               GREATEST(similarity(m."name", ${q}), 0) AS sim
        FROM "ProductModel" m
        WHERE EXISTS (SELECT 1 FROM "ProductVariant" v JOIN "ProductListing" l ON l."variantId" = v."id"
                      WHERE v."modelId" = m."id" AND l."status" = 'PUBLISHED')
          AND (m."name" ILIKE ${prefix} OR similarity(m."name", ${q}) > 0.25)
        UNION ALL
        SELECT 'variant' AS type, v."name" AS name, v."sku" AS slug,
               GREATEST(similarity(v."name", ${q}), 0) AS sim
        FROM "ProductVariant" v
        WHERE EXISTS (SELECT 1 FROM "ProductListing" l WHERE l."variantId" = v."id" AND l."status" = 'PUBLISHED')
          AND (v."name" ILIKE ${prefix} OR similarity(v."name", ${q}) > 0.25)
        UNION ALL
        SELECT 'brand' AS type, b."name" AS name, b."slug" AS slug,
               GREATEST(similarity(b."name", ${q}), 0) AS sim
        FROM "Brand" b
        WHERE EXISTS (SELECT 1 FROM "ProductModel" m JOIN "ProductVariant" v ON v."modelId" = m."id"
                      JOIN "ProductListing" l ON l."variantId" = v."id"
                      WHERE m."brandId" = b."id" AND l."status" = 'PUBLISHED')
          AND (b."name" ILIKE ${prefix} OR similarity(b."name", ${q}) > 0.25)
      ) s
      ORDER BY sim DESC, name ASC
      LIMIT ${limit}`);
    return rows.map((r) => ({ type: r.type as SearchSuggestion["type"], name: r.name, slug: r.slug }));
  } catch {
    // pg_trgm unavailable: plain prefix match only.
    const [models, variants, brands] = await Promise.all([
      prisma.productModel.findMany({
        where: { name: { startsWith: q, mode: "insensitive" }, variants: { some: { listings: { some: { status: "PUBLISHED" } } } } },
        select: { name: true, slug: true }, orderBy: { name: "asc" }, take: limit,
      }),
      prisma.productVariant.findMany({
        where: { name: { startsWith: q, mode: "insensitive" }, listings: { some: { status: "PUBLISHED" } } },
        select: { name: true, sku: true }, orderBy: { name: "asc" }, take: limit,
      }),
      prisma.brand.findMany({
        where: { name: { startsWith: q, mode: "insensitive" }, models: { some: { variants: { some: { listings: { some: { status: "PUBLISHED" } } } } } } },
        select: { name: true, slug: true }, orderBy: { name: "asc" }, take: limit,
      }),
    ]);
    const out: SearchSuggestion[] = [
      ...models.map((m) => ({ type: "model" as const, name: m.name, slug: m.slug })),
      ...variants.map((v) => ({ type: "variant" as const, name: v.name, slug: v.sku })),
      ...brands.map((b) => ({ type: "brand" as const, name: b.name, slug: b.slug })),
    ];
    return out.slice(0, limit);
  }
}

// ---------- Public brand detail ----------

export async function getBrandBySlug(slug: string) {
  const brand = await prisma.brand.findUnique({ where: { slug } });
  if (!brand) throw notFound("Brand not found");
  const { rows, total } = await listPublicProducts({ brand: slug }, 24, 0);
  return { brand, listings: rows, total };
}

// ---------- Public collections & deals (derived, no Collection model) ----------

export interface PublicCollection {
  id: string;
  slug: string;
  title: string;
  type: "bundle" | "promotion" | "category";
  description: string | null;
  listingCount: number;
}

type PromotionWithRules = Prisma.PromotionGetPayload<{ include: { rules: true } }>;

/** A promotion is currently valid when ACTIVE and inside its [startsAt, endsAt] window. */
export function isPromotionCurrentlyValid(p: { status: string; startsAt: Date | null; endsAt: Date | null }, now = new Date()): boolean {
  if (p.status !== "ACTIVE") return false;
  if (p.startsAt && p.startsAt > now) return false;
  if (p.endsAt && p.endsAt < now) return false;
  return true;
}

/**
 * PromotionRule convention (no rule reader existed before this change):
 * CATEGORY ruleValue = category slug, VARIANT ruleValue = variant SKU,
 * MIN_QTY rules do not restrict eligibility. No rules = every published
 * listing is eligible.
 */
export function eligibleListingWhere(promotion: PromotionWithRules): Prisma.ProductListingWhereInput {
  const base: Prisma.ProductListingWhereInput = { status: "PUBLISHED" };
  const categorySlugs = promotion.rules.filter((r) => r.ruleType === "CATEGORY").map((r) => r.ruleValue);
  const variantSkus = promotion.rules.filter((r) => r.ruleType === "VARIANT").map((r) => r.ruleValue);
  if (categorySlugs.length === 0 && variantSkus.length === 0) return base;
  return {
    ...base,
    OR: [
      ...(categorySlugs.length > 0 ? [{ variant: { model: { category: { slug: { in: categorySlugs } } } } }] : []),
      ...(variantSkus.length > 0 ? [{ variant: { sku: { in: variantSkus } } }] : []),
    ],
  };
}

/** Discount for one listing price under a promotion; integer paisa, capped by maxDiscountMinor and the price itself. */
export function promotionDiscountFor(priceMinor: bigint, promotion: PromotionWithRules): { discountMinor: bigint; discountedPriceMinor: bigint } {
  let discountMinor: bigint;
  if (promotion.discountType === "PERCENT") {
    discountMinor = percentOf(priceMinor, Number(promotion.discountValue));
  } else {
    discountMinor = promotion.discountValue;
  }
  if (promotion.maxDiscountMinor !== null && discountMinor > promotion.maxDiscountMinor) {
    discountMinor = promotion.maxDiscountMinor;
  }
  if (discountMinor > priceMinor) discountMinor = priceMinor;
  if (discountMinor < 0n) discountMinor = 0n;
  return { discountMinor, discountedPriceMinor: priceMinor - discountMinor };
}

/**
 * Collections are DERIVED — there is no Collection model. A collection is
 * either a PUBLISHED bundle, a currently-valid ACTIVE promotion, or a
 * top-level ACTIVE category with at least one published listing. The list is
 * real derived data; when nothing qualifies it is an empty list, never a
 * fabricated one.
 */
export async function listPublicCollections(): Promise<PublicCollection[]> {
  const now = new Date();
  const [bundles, promotions, categoryCounts] = await Promise.all([
    prisma.bundle.findMany({
      where: { status: "PUBLISHED" },
      include: { _count: { select: { items: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.promotion.findMany({
      where: {
        status: "ACTIVE",
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
      },
      include: { rules: true },
      orderBy: { title: "asc" },
    }),
    prisma.$queryRaw<Array<{ id: string; slug: string; title: string; listingCount: bigint }>>(Prisma.sql`
      SELECT c."id" AS "id", c."slug" AS "slug", c."title" AS "title", COUNT(l."id") AS "listingCount"
      FROM "Category" c
      JOIN "ProductModel" m ON m."categoryId" = c."id"
      JOIN "ProductVariant" v ON v."modelId" = m."id"
      JOIN "ProductListing" l ON l."variantId" = v."id" AND l."status" = 'PUBLISHED'
      WHERE c."status" = 'ACTIVE' AND c."parentId" IS NULL
      GROUP BY c."id", c."slug", c."title"
      ORDER BY c."title" ASC`),
  ]);
  const out: PublicCollection[] = [];
  for (const b of bundles) {
    out.push({ id: b.id, slug: b.slug, title: b.name, type: "bundle", description: b.description, listingCount: b._count.items });
  }
  for (const p of promotions) {
    const listingCount = await prisma.productListing.count({ where: eligibleListingWhere(p) });
    out.push({ id: p.id, slug: p.code ?? p.id, title: p.title, type: "promotion", description: p.description, listingCount });
  }
  for (const c of categoryCounts) {
    out.push({ id: c.id, slug: c.slug, title: c.title, type: "category", description: null, listingCount: Number(c.listingCount) });
  }
  return out;
}

// ---------- Public deals ----------

export interface PublicDeal {
  promotion: {
    id: string;
    code: string | null;
    title: string;
    description: string | null;
    discountType: string;
    discountValue: bigint;
    maxDiscountMinor: bigint | null;
    endsAt: Date | null;
  };
  listings: Array<ReturnType<typeof toPublicProduct> & { originalPriceMinor: bigint; discountMinor: bigint; discountedPriceMinor: bigint }>;
}

export async function listPublicDeals(limit: number, offset: number): Promise<{ deals: PublicDeal[]; total: number }> {
  const now = new Date();
  const promotions = await prisma.promotion.findMany({
    where: {
      status: "ACTIVE",
      OR: [{ startsAt: null }, { startsAt: { lte: now } }],
      AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
    },
    include: { rules: true },
    orderBy: [{ endsAt: "asc" }, { title: "asc" }],
  });
  const valid = promotions.filter((p) => isPromotionCurrentlyValid(p, now));
  const deals: PublicDeal[] = [];
  for (const p of valid) {
    const where = eligibleListingWhere(p);
    const rows = await prisma.productListing.findMany({
      where,
      include: publicListingInclude,
      orderBy: [{ publishAt: "desc" }, { createdAt: "desc" }],
    });
    const listings = rows.map((l) => {
      const { discountMinor, discountedPriceMinor } = promotionDiscountFor(l.priceMinor, p);
      return { ...toPublicProduct(l), originalPriceMinor: l.priceMinor, discountMinor, discountedPriceMinor };
    });
    deals.push({
      promotion: {
        id: p.id,
        code: p.code,
        title: p.title,
        description: p.description,
        discountType: p.discountType,
        discountValue: p.discountValue,
        maxDiscountMinor: p.maxDiscountMinor,
        endsAt: p.endsAt,
      },
      listings,
    });
  }
  const total = deals.length;
  return { deals: deals.slice(offset, offset + limit), total };
}

/** Single derived collection by slug (bundle / promotion code / category slug). */
export async function getPublicCollection(slug: string) {
  const collections = await listPublicCollections();
  const found = collections.find((c) => c.slug === slug);
  if (!found) throw notFound("Collection not found");
  let rows: Array<ReturnType<typeof toPublicProduct>> = [];
  if (found.type === "bundle") {
    const bundle = await getPublicBundle(slug);
    const variantIds = bundle.items.map((i) => i.variantId);
    const listings = await prisma.productListing.findMany({
      where: { status: "PUBLISHED", variantId: { in: variantIds } },
      include: publicListingInclude,
      orderBy: { publishAt: "desc" },
    });
    rows = listings.map(toPublicProduct);
  } else if (found.type === "promotion") {
    const promotion = await prisma.promotion.findUnique({ where: { id: found.id }, include: { rules: true } });
    if (!promotion) throw notFound("Collection not found");
    const listings = await prisma.productListing.findMany({
      where: eligibleListingWhere(promotion),
      include: publicListingInclude,
      orderBy: { publishAt: "desc" },
    });
    rows = listings.map(toPublicProduct);
  } else {
    const listings = await prisma.productListing.findMany({
      where: { status: "PUBLISHED", variant: { model: { category: { slug } } } },
      include: publicListingInclude,
      orderBy: { publishAt: "desc" },
    });
    rows = listings.map(toPublicProduct);
  }
  return { ...found, items: rows.map((r) => ({ slug: r.slug, title: r.title, name: r.title })), listings: rows };
}

/** Single deal by promotion code (case-insensitive) or promotion id. */
export async function getPublicDeal(slug: string) {
  // NB: `id` is a @db.Uuid column — passing a non-UUID slug into the id
  // filter makes Prisma throw (500). Only test the id clause for UUIDs.
  const isUuid = /^[0-9a-f-]{36}$/i.test(slug);
  const promotion = await prisma.promotion.findFirst({
    where: { OR: [{ code: { equals: slug, mode: "insensitive" } }, ...(isUuid ? [{ id: slug }] : [])] },
    include: { rules: true },
  });
  if (!promotion || !isPromotionCurrentlyValid(promotion)) throw notFound("Deal not found");
  const rows = await prisma.productListing.findMany({
    where: eligibleListingWhere(promotion),
    include: publicListingInclude,
    orderBy: [{ publishAt: "desc" }, { createdAt: "desc" }],
  });
  const listings = rows.map((l) => {
    const { discountMinor, discountedPriceMinor } = promotionDiscountFor(l.priceMinor, promotion);
    return { ...toPublicProduct(l), originalPriceMinor: l.priceMinor, discountMinor, discountedPriceMinor };
  });
  const deal: PublicDeal = {
    promotion: {
      id: promotion.id,
      code: promotion.code,
      title: promotion.title,
      description: promotion.description,
      discountType: promotion.discountType,
      discountValue: promotion.discountValue,
      maxDiscountMinor: promotion.maxDiscountMinor,
      endsAt: promotion.endsAt,
    },
    listings,
  };
  return {
    ...deal,
    slug: promotion.code ?? promotion.id,
    title: promotion.title,
    description: promotion.description,
    items: listings.map((l) => ({ slug: l.slug, title: l.title, name: l.title })),
  };
}

// ---------- Admin listings ----------

export async function createListing(input: CreateListingInput, actorId: string | null, requestId?: string) {
  const variant = await prisma.productVariant.findUnique({ where: { id: input.variantId } });
  if (!variant) throw notFound("Variant not found");
  const condition = await prisma.conditionDefinition.findUnique({ where: { id: input.conditionId } });
  if (!condition) throw notFound("Condition not found");
  if (variant.trackingMode === "SERIALIZED") {
    if (!input.unitId) throw unprocessable("Serialized listings require a unitId");
    const unit = await prisma.inventoryUnit.findUnique({ where: { id: input.unitId } });
    if (!unit) throw notFound("Unit not found");
    if (unit.variantId !== variant.id) throw unprocessable("Unit does not belong to this variant");
    const live = await prisma.productListing.findFirst({
      where: { unitId: input.unitId, status: { not: "ARCHIVED" } },
    });
    if (live) throw conflict("Unit already has a live listing");
  } else if (input.unitId) {
    throw unprocessable("Quantity listings must not reference a unit");
  }
  const slug = input.slug ?? `${slugify(input.title)}-${randomSuffix()}`;
  const created = await prisma.productListing.create({
    data: {
      variantId: input.variantId,
      unitId: input.unitId ?? null,
      conditionId: input.conditionId,
      slug,
      title: input.title,
      description: input.description,
      status: "DRAFT",
      priceMinor: input.priceMinor,
      compareAtMinor: input.compareAtMinor ?? null,
      currency: input.currency ?? "BDT",
      warrantyPolicyVersionId: input.warrantyPolicyVersionId ?? null,
    },
  });
  await audit(actorId, "catalog.listing.create", "ProductListing", created.id, { slug }, requestId);
  return created;
}

export async function updateListing(
  id: string,
  input: UpdateListingInput,
  actorId: string | null,
  requestId?: string,
) {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.productListing.findUnique({ where: { id } });
    if (!existing) throw notFound("Listing not found");
    if (existing.version !== input.version) {
      throw conflict(`Listing version mismatch: expected ${existing.version}`);
    }
    // A PATCH that carries the listing's current status is a no-op, not a
    // transition: edit forms always send the full field set, so DRAFT -> DRAFT
    // must not 409 (the browser edit flow hit this on every save).
    if (input.status !== undefined && input.status !== existing.status) {
      assertTransition(LISTING_TRANSITIONS, existing.status, input.status, "Listing");
    }
    const priceChanged = input.priceMinor !== undefined && input.priceMinor !== existing.priceMinor;
    const row = await tx.productListing.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.priceMinor !== undefined ? { priceMinor: input.priceMinor } : {}),
        ...(input.compareAtMinor !== undefined ? { compareAtMinor: input.compareAtMinor } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.warrantyPolicyVersionId !== undefined
          ? { warrantyPolicyVersionId: input.warrantyPolicyVersionId }
          : {}),
        version: { increment: 1 },
      },
    });
    if (priceChanged && input.priceMinor !== undefined) {
      await tx.priceHistory.create({
        data: {
          listingId: id,
          priceMinor: input.priceMinor,
          previousPriceMinor: existing.priceMinor,
          changedById: actorId,
          reason: input.reason ?? null,
          effectiveAt: new Date(),
        },
      });
    }
    return row;
  });
  await audit(actorId, "catalog.listing.update", "ProductListing", id, { version: String(input.version) }, requestId);
  return updated;
}

async function missingRequiredAttributes(listing: ProductListing): Promise<string[]> {
  const variant = await prisma.productVariant.findUnique({
    where: { id: listing.variantId },
    include: { model: true },
  });
  if (!variant) return ["variant"];
  const defs = await prisma.categoryAttribute.findMany({
    where: { categoryId: variant.model.categoryId, required: true },
    select: { attributeId: true, level: true, attribute: { select: { key: true } } },
  });
  if (defs.length === 0) return [];
  const [modelKeys, variantKeys, unitKeys] = await Promise.all([
    prisma.modelAttributeValue.findMany({ where: { modelId: variant.modelId }, select: { attributeKey: true } }),
    prisma.variantAttributeValue.findMany({ where: { variantId: variant.id }, select: { attributeKey: true } }),
    listing.unitId
      ? prisma.unitAttributeValue.findMany({ where: { unitId: listing.unitId }, select: { attributeKey: true } })
      : Promise.resolve([] as { attributeKey: string }[]),
  ]);
  const present: Record<string, Set<string>> = {
    MODEL: new Set(modelKeys.map((r) => r.attributeKey)),
    VARIANT: new Set(variantKeys.map((r) => r.attributeKey)),
    UNIT: new Set(unitKeys.map((r) => r.attributeKey)),
  };
  const missing: string[] = [];
  for (const def of defs) {
    const set = present[def.level];
    if (!set || !set.has(def.attribute.key)) missing.push(def.attribute.key);
  }
  return missing;
}

export async function publishListing(id: string, actorId: string | null, requestId?: string) {
  const published = await prisma.$transaction(async (tx) => {
    const listing = await tx.productListing.findUnique({ where: { id } });
    if (!listing) throw notFound("Listing not found");
    if (listing.status !== "READY") {
      throw unprocessable(`Only READY listings can be published (current: ${listing.status})`);
    }
    const variant = await tx.productVariant.findUnique({ where: { id: listing.variantId } });
    if (!variant) throw notFound("Variant not found");
    const missing = await missingRequiredAttributes(listing);
    if (missing.length > 0) {
      throw unprocessable(`Required attributes missing: ${missing.join(", ")}`);
    }
    if (variant.trackingMode === "SERIALIZED") {
      if (!listing.unitId) throw unprocessable("Serialized listing has no unit");
      const unit = await tx.inventoryUnit.findUnique({ where: { id: listing.unitId } });
      if (!unit) throw notFound("Unit not found");
      if (unit.status !== "QC_APPROVED" && unit.status !== "AVAILABLE") {
        throw unprocessable(`Serialized unit must be QC_APPROVED or AVAILABLE (current: ${unit.status})`);
      }
    } else {
      const balances = await tx.inventoryBalance.findMany({
        where: { batch: { variantId: variant.id } },
        select: { onHand: true, reserved: true, allocated: true, unavailable: true },
      });
      const available = balances.reduce(
        (a, b) => a + Math.max(0, b.onHand - b.reserved - b.allocated - b.unavailable),
        0,
      );
      if (available <= 0) throw unprocessable("No available quantity stock for this variant");
    }
    assertTransition(LISTING_TRANSITIONS, listing.status, "PUBLISHED", "Listing");
    return tx.productListing.update({
      where: { id },
      data: { status: "PUBLISHED", publishAt: new Date() },
    });
  });
  await audit(actorId, "catalog.listing.publish", "ProductListing", id, { status: "PUBLISHED" }, requestId);
  return published;
}

export async function unpublishListing(id: string, actorId: string | null, requestId?: string) {
  const listing = await prisma.productListing.findUnique({ where: { id } });
  if (!listing) throw notFound("Listing not found");
  assertTransition(LISTING_TRANSITIONS, listing.status, "UNPUBLISHED", "Listing");
  const updated = await prisma.productListing.update({ where: { id }, data: { status: "UNPUBLISHED" } });
  await audit(actorId, "catalog.listing.unpublish", "ProductListing", id, { status: "UNPUBLISHED" }, requestId);
  return updated;
}

export async function archiveListing(id: string, actorId: string | null, requestId?: string) {
  const listing = await prisma.productListing.findUnique({ where: { id } });
  if (!listing) throw notFound("Listing not found");
  if (listing.status === "ARCHIVED") return listing;
  assertTransition(LISTING_TRANSITIONS, listing.status, "ARCHIVED", "Listing");
  const updated = await prisma.productListing.update({ where: { id }, data: { status: "ARCHIVED" } });
  await audit(actorId, "catalog.listing.archive", "ProductListing", id, { status: "ARCHIVED" }, requestId);
  return updated;
}

export async function listAdminListings(status: string | undefined, limit: number, offset: number) {
  const where: Prisma.ProductListingWhereInput = status
    ? { status: status as ProductListing["status"] }
    : {};
  const [total, rows] = await Promise.all([
    prisma.productListing.count({ where }),
    prisma.productListing.findMany({
      where,
      include: {
        variant: { include: { model: { include: { brand: true, category: true } } } },
        condition: true,
        unit: { select: { id: true, internalCode: true, status: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

// ---------- Compatibility / Bundles ----------

export async function listCompatibility(variantId: string) {
  const variant = await prisma.productVariant.findUnique({ where: { id: variantId } });
  if (!variant) throw notFound("Variant not found");
  const rows = await prisma.compatibilityMapping.findMany({
    where: { variantId },
    orderBy: { createdAt: "asc" },
  });
  const targets = await prisma.productVariant.findMany({
    where: { id: { in: rows.map((r) => r.compatibleVariantId) } },
    include: { model: { select: { id: true, slug: true, name: true } } },
  });
  const byId = new Map(targets.map((t) => [t.id, t]));
  return rows.map((r) => ({ ...r, compatibleVariant: byId.get(r.compatibleVariantId) ?? null }));
}

export async function createCompatibility(input: CreateCompatibilityInput, actorId: string | null, requestId?: string) {
  if (input.variantId === input.compatibleVariantId) {
    throw unprocessable("A variant cannot be compatible with itself");
  }
  const [a, b] = await Promise.all([
    prisma.productVariant.findUnique({ where: { id: input.variantId } }),
    prisma.productVariant.findUnique({ where: { id: input.compatibleVariantId } }),
  ]);
  if (!a || !b) throw notFound("Variant not found");
  const created = await prisma.compatibilityMapping.create({
    data: { variantId: input.variantId, compatibleVariantId: input.compatibleVariantId, note: input.note },
  });
  await audit(actorId, "catalog.compatibility.create", "CompatibilityMapping", created.id, {
    variantId: input.variantId,
  }, requestId);
  return created;
}

export async function listPublicBundles() {
  return prisma.bundle.findMany({
    where: { status: "PUBLISHED" },
    include: { items: { include: { variant: { include: { model: { select: { name: true, slug: true } } } } } } },
    orderBy: { name: "asc" },
  });
}

export async function getPublicBundle(slug: string) {
  const bundle = await prisma.bundle.findUnique({
    where: { slug },
    include: { items: { include: { variant: { include: { model: { select: { name: true, slug: true } } } } } } },
  });
  if (!bundle || bundle.status !== "PUBLISHED") throw notFound("Bundle not found");
  return bundle;
}

export async function createBundle(input: CreateBundleInput, actorId: string | null, requestId?: string) {
  const variantIds = [...new Set(input.items.map((i) => i.variantId))];
  const found = await prisma.productVariant.findMany({ where: { id: { in: variantIds } }, select: { id: true } });
  if (found.length !== variantIds.length) throw notFound("One or more variants not found");
  const slug = input.slug ?? `${slugify(input.name)}-${randomSuffix()}`;
  const created = await prisma.$transaction(async (tx) => {
    const bundle = await tx.bundle.create({
      data: {
        name: input.name,
        slug,
        description: input.description,
        status: input.status ?? "DRAFT",
      },
    });
    await tx.bundleItem.createMany({
      data: input.items.map((i) => ({ bundleId: bundle.id, variantId: i.variantId, quantity: i.quantity })),
    });
    return tx.bundle.findUniqueOrThrow({
      where: { id: bundle.id },
      include: { items: true },
    });
  });
  await audit(actorId, "catalog.bundle.create", "Bundle", created.id, { slug }, requestId);
  return created;
}

// ---------- Admin reads (Bug H) ----------
import { parseSort, sortOrderBy } from "../../lib/admin-read";

export interface AdminListFilters {
  search?: string;
  status?: string;
}

export async function listAdminCategories(
  filters: AdminListFilters,
  sort: { field: string; dir: "asc" | "desc" },
  limit: number,
  offset: number,
) {
  const where: Prisma.CategoryWhereInput = {
    ...(filters.status ? { status: filters.status as CategoryStatus } : {}),
    ...(filters.search
      ? { OR: [{ title: { contains: filters.search, mode: "insensitive" } }, { slug: { contains: filters.search, mode: "insensitive" } }] }
      : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.category.count({ where }),
    prisma.category.findMany({
      where,
      include: { _count: { select: { models: true, children: true } } },
      orderBy: [sortOrderBy(sort) as Prisma.CategoryOrderByWithRelationInput, { id: "desc" }],
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getAdminCategory(id: string) {
  const row = await prisma.category.findUnique({
    where: { id },
    include: {
      parent: { select: { id: true, slug: true, title: true } },
      children: { orderBy: { sortOrder: "asc" } },
      categoryAttributes: { include: { attribute: true }, orderBy: { sortOrder: "asc" } },
      _count: { select: { models: true } },
    },
  });
  if (!row) throw notFound("Category not found");
  return row;
}

export async function listCategoryAttributes(id: string) {
  const category = await prisma.category.findUnique({ where: { id }, select: { id: true } });
  if (!category) throw notFound("Category not found");
  return prisma.categoryAttribute.findMany({
    where: { categoryId: id },
    include: { attribute: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
}

export async function listAdminBrands(
  filters: AdminListFilters,
  sort: { field: string; dir: "asc" | "desc" },
  limit: number,
  offset: number,
) {
  const where: Prisma.BrandWhereInput = filters.search
    ? { OR: [{ name: { contains: filters.search, mode: "insensitive" } }, { slug: { contains: filters.search, mode: "insensitive" } }] }
    : {};
  const [total, rows] = await Promise.all([
    prisma.brand.count({ where }),
    prisma.brand.findMany({
      where,
      include: { _count: { select: { models: true } } },
      orderBy: [sortOrderBy(sort) as Prisma.BrandOrderByWithRelationInput, { id: "desc" }],
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getAdminBrand(id: string) {
  const row = await prisma.brand.findUnique({
    where: { id },
    include: { models: { orderBy: { name: "asc" } } },
  });
  if (!row) throw notFound("Brand not found");
  return row;
}

export async function listAdminModels(
  filters: AdminListFilters & { categoryId?: string; brandId?: string },
  sort: { field: string; dir: "asc" | "desc" },
  limit: number,
  offset: number,
) {
  const where: Prisma.ProductModelWhereInput = {
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.brandId ? { brandId: filters.brandId } : {}),
    ...(filters.status ? { status: filters.status as Prisma.ProductModelWhereInput["status"] } : {}),
    ...(filters.search ? { name: { contains: filters.search, mode: "insensitive" } } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.productModel.count({ where }),
    prisma.productModel.findMany({
      where,
      include: {
        brand: { select: { id: true, slug: true, name: true } },
        category: { select: { id: true, slug: true, title: true } },
        _count: { select: { variants: true } },
      },
      orderBy: [sortOrderBy(sort) as Prisma.ProductModelOrderByWithRelationInput, { id: "desc" }],
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getAdminModel(id: string) {
  const row = await prisma.productModel.findUnique({
    where: { id },
    include: {
      brand: true,
      category: { select: { id: true, slug: true, title: true } },
      variants: { orderBy: { name: "asc" } },
      attributeValues: true,
    },
  });
  if (!row) throw notFound("Model not found");
  return row;
}

export async function listAdminVariants(
  filters: AdminListFilters & { modelId?: string },
  sort: { field: string; dir: "asc" | "desc" },
  limit: number,
  offset: number,
) {
  const where: Prisma.ProductVariantWhereInput = {
    ...(filters.modelId ? { modelId: filters.modelId } : {}),
    ...(filters.status ? { status: filters.status as Prisma.ProductVariantWhereInput["status"] } : {}),
    ...(filters.search
      ? { OR: [{ name: { contains: filters.search, mode: "insensitive" } }, { sku: { contains: filters.search, mode: "insensitive" } }] }
      : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.productVariant.count({ where }),
    prisma.productVariant.findMany({
      where,
      include: {
        model: { include: { brand: { select: { id: true, slug: true, name: true } }, category: { select: { id: true, slug: true, title: true } } } },
        _count: { select: { units: true, listings: true } },
      },
      orderBy: [sortOrderBy(sort) as Prisma.ProductVariantOrderByWithRelationInput, { id: "desc" }],
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getAdminVariant(id: string) {
  const row = await prisma.productVariant.findUnique({
    where: { id },
    include: {
      model: { include: { brand: true, category: { select: { id: true, slug: true, title: true } } } },
      attributeValues: true,
      listings: { select: { id: true, slug: true, title: true, status: true, priceMinor: true } },
    },
  });
  if (!row) throw notFound("Variant not found");
  return row;
}

export async function listAdminAttributes(
  filters: AdminListFilters & { groupId?: string; type?: string },
  sort: { field: string; dir: "asc" | "desc" },
  limit: number,
  offset: number,
) {
  const where: Prisma.AttributeDefinitionWhereInput = {
    ...(filters.groupId ? { groupId: filters.groupId } : {}),
    ...(filters.type ? { type: filters.type as Prisma.AttributeDefinitionWhereInput["type"] } : {}),
    ...(filters.search
      ? { OR: [{ label: { contains: filters.search, mode: "insensitive" } }, { key: { contains: filters.search, mode: "insensitive" } }] }
      : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.attributeDefinition.count({ where }),
    prisma.attributeDefinition.findMany({
      where,
      include: { group: true, options: { orderBy: { sortOrder: "asc" } } },
      orderBy: [sortOrderBy(sort) as Prisma.AttributeDefinitionOrderByWithRelationInput, { id: "desc" }],
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getAdminAttribute(id: string) {
  const row = await prisma.attributeDefinition.findUnique({
    where: { id },
    include: { group: true, options: { orderBy: { sortOrder: "asc" } } },
  });
  if (!row) throw notFound("Attribute not found");
  return row;
}

export async function listAdminAttributeGroups(
  sort: { field: string; dir: "asc" | "desc" },
  limit: number,
  offset: number,
) {
  const [total, rows] = await Promise.all([
    prisma.attributeGroup.count(),
    prisma.attributeGroup.findMany({
      include: { _count: { select: { attributes: true } } },
      orderBy: [sortOrderBy(sort) as Prisma.AttributeGroupOrderByWithRelationInput, { id: "desc" }],
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getAdminAttributeGroup(id: string) {
  const row = await prisma.attributeGroup.findUnique({
    where: { id },
    include: { attributes: { orderBy: { sortOrder: "asc" } } },
  });
  if (!row) throw notFound("Attribute group not found");
  return row;
}

export async function listAdminConditions(
  filters: { active?: boolean },
  sort: { field: string; dir: "asc" | "desc" },
  limit: number,
  offset: number,
) {
  const where: Prisma.ConditionDefinitionWhereInput = filters.active !== undefined ? { active: filters.active } : {};
  const [total, rows] = await Promise.all([
    prisma.conditionDefinition.count({ where }),
    prisma.conditionDefinition.findMany({
      where,
      include: { _count: { select: { units: true, listings: true } } },
      orderBy: [sortOrderBy(sort) as Prisma.ConditionDefinitionOrderByWithRelationInput, { id: "desc" }],
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getAdminCondition(id: string) {
  const row = await prisma.conditionDefinition.findUnique({ where: { id } });
  if (!row) throw notFound("Condition not found");
  return row;
}

export async function listAdminCompatibility(
  filters: { variantId?: string },
  limit: number,
  offset: number,
) {
  const where: Prisma.CompatibilityMappingWhereInput = filters.variantId ? { variantId: filters.variantId } : {};
  const [total, rows] = await Promise.all([
    prisma.compatibilityMapping.count({ where }),
    prisma.compatibilityMapping.findMany({ where, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
  ]);
  const variantIds = [...new Set(rows.flatMap((r) => [r.variantId, r.compatibleVariantId]))];
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds } },
    include: { model: { select: { id: true, slug: true, name: true } } },
  });
  const byId = new Map(variants.map((v) => [v.id, v]));
  return {
    rows: rows.map((r) => ({ ...r, variant: byId.get(r.variantId) ?? null, compatibleVariant: byId.get(r.compatibleVariantId) ?? null })),
    total,
  };
}

export async function listAdminBundles(
  filters: AdminListFilters,
  sort: { field: string; dir: "asc" | "desc" },
  limit: number,
  offset: number,
) {
  const where: Prisma.BundleWhereInput = {
    ...(filters.status ? { status: filters.status as Prisma.BundleWhereInput["status"] } : {}),
    ...(filters.search ? { name: { contains: filters.search, mode: "insensitive" } } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.bundle.count({ where }),
    prisma.bundle.findMany({
      where,
      include: {
        items: { include: { variant: { include: { model: { select: { name: true, slug: true } } } } } },
        _count: { select: { items: true, offers: true } },
      },
      orderBy: [sortOrderBy(sort) as Prisma.BundleOrderByWithRelationInput, { id: "desc" }],
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export async function getAdminBundle(id: string) {
  const row = await prisma.bundle.findUnique({
    where: { id },
    include: {
      items: { include: { variant: { include: { model: { include: { brand: { select: { id: true, slug: true, name: true } } } } } } } },
      offers: true,
    },
  });
  if (!row) throw notFound("Bundle not found");
  return row;
}

export async function getAdminListing(id: string) {
  const row = await prisma.productListing.findUnique({
    where: { id },
    include: {
      variant: { include: { model: { include: { brand: true, category: true } } } },
      condition: true,
      unit: { select: { id: true, internalCode: true, status: true } },
      warrantyPolicyVersion: { include: { policy: { select: { id: true, name: true } } } },
      media: { include: { mediaAsset: { select: { id: true, status: true, contentType: true } } }, orderBy: { sortOrder: "asc" } },
      priceHistory: { orderBy: { createdAt: "desc" }, take: 10 },
    },
  });
  if (!row) throw notFound("Listing not found");
  return row;
}

/** Listings with publishAt in the future (ListingStatus has no SCHEDULED
 * value — scheduling is a future publishAt on DRAFT/READY rows). */
export async function listScheduledListings(limit: number, offset: number) {
  const where: Prisma.ProductListingWhereInput = {
    publishAt: { gt: new Date() },
    status: { not: "ARCHIVED" },
  };
  const [total, rows] = await Promise.all([
    prisma.productListing.count({ where }),
    prisma.productListing.findMany({
      where,
      include: {
        variant: { include: { model: { include: { brand: true, category: true } } } },
        condition: true,
      },
      orderBy: [{ publishAt: "asc" }, { id: "desc" }],
      take: limit,
      skip: offset,
    }),
  ]);
  return { rows, total };
}

export type { AttributeDefinition };

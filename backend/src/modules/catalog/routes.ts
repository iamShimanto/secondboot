import { Router } from "express";
import type { Request } from "express";
import { requireAuth, requirePermission } from "../../middleware/auth";
import { asyncHandler, pageMeta, pagination } from "../../lib/http";
import {
  assignCategoryAttributesSchema,
  createAttributeGroupSchema,
  createAttributeSchema,
  createBrandSchema,
  createBundleSchema,
  createCategorySchema,
  createCompatibilitySchema,
  createConditionSchema,
  createListingSchema,
  createModelSchema,
  createVariantSchema,
  publicProductsQuerySchema,
  searchQuerySchema,
  setAttributeValuesSchema,
  updateAttributeSchema,
  updateBrandSchema,
  updateCategorySchema,
  updateListingSchema,
  updateModelSchema,
  updateVariantSchema,
} from "./schemas";
import { parseSort } from "../../lib/admin-read";
import * as catalog from "./service";

export const catalogRouter = Router();

/** Read a declared `:name` route param (always present for the matched route). */
function param(req: Request, name: string): string {
  return req.params[name] as string;
}

// ---------- Public catalog ----------
catalogRouter.get(
  "/catalog/categories",
  asyncHandler(async (req, res) => {
    const parentId = typeof req.query.parentId === "string" ? req.query.parentId : undefined;
    const status = req.query.status === "ARCHIVED" ? "ARCHIVED" : "ACTIVE";
    if (parentId !== undefined) {
      const rows = await catalog.listCategoriesFlat(parentId, status);
      res.json({ data: rows });
      return;
    }
    const tree = await catalog.listCategoryTree(status);
    res.json({ data: tree });
  }),
);

catalogRouter.get(
  "/catalog/categories/:slug",
  asyncHandler(async (req, res) => {
    const row = await catalog.getCategoryBySlug(param(req, "slug"));
    if (!row) {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Category not found" } });
      return;
    }
    res.json({ data: row });
  }),
);

catalogRouter.get(
  "/catalog/brands",
  asyncHandler(async (_req, res) => {
    res.json({ data: await catalog.listBrands() });
  }),
);

catalogRouter.get(
  "/catalog/brands/:slug",
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getBrandBySlug(param(req, "slug")) });
  }),
);

catalogRouter.get(
  "/catalog/search/suggestions",
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!q) {
      res.status(422).json({ error: { code: "VALIDATION_ERROR", message: "q query parameter is required" } });
      return;
    }
    const limit = Math.min(Math.max(Number(req.query.limit ?? 8) || 8, 1), 20);
    res.json({ data: await catalog.searchSuggestions(q, limit) });
  }),
);

catalogRouter.get(
  "/catalog/collections",
  asyncHandler(async (_req, res) => {
    res.json({ data: await catalog.listPublicCollections() });
  }),
);

catalogRouter.get(
  "/catalog/collections/:slug",
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getPublicCollection(param(req, "slug")) });
  }),
);

catalogRouter.get(
  "/catalog/deals",
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const { deals, total } = await catalog.listPublicDeals(limit, offset);
    res.json({ data: deals, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/catalog/deals/:slug",
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getPublicDeal(param(req, "slug")) });
  }),
);

catalogRouter.get(
  "/catalog/models",
  asyncHandler(async (req, res) => {
    const categoryId = typeof req.query.categoryId === "string" ? req.query.categoryId : undefined;
    const brandId = typeof req.query.brandId === "string" ? req.query.brandId : undefined;
    res.json({ data: await catalog.listModels(categoryId, brandId) });
  }),
);

catalogRouter.get(
  "/catalog/variants",
  asyncHandler(async (req, res) => {
    const modelId = typeof req.query.modelId === "string" ? req.query.modelId : undefined;
    res.json({ data: await catalog.listVariants(modelId) });
  }),
);

catalogRouter.get(
  "/catalog/attributes",
  asyncHandler(async (_req, res) => {
    res.json({ data: await catalog.listAttributes() });
  }),
);

catalogRouter.get(
  "/catalog/conditions",
  asyncHandler(async (_req, res) => {
    res.json({ data: await catalog.listConditions(true) });
  }),
);

catalogRouter.get(
  "/catalog/products",
  asyncHandler(async (req, res) => {
    const query = publicProductsQuerySchema.parse(req.query);
    const { limit, offset } = pagination(req);
    const { rows, total } = await catalog.listPublicProducts(query, limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/catalog/search",
  asyncHandler(async (req, res) => {
    const { q } = searchQuerySchema.parse(req.query);
    const { limit, offset } = pagination(req);
    const { rows, total } = await catalog.searchPublicProducts(q, limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/catalog/products/:slug",
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getPublicProductBySlug(param(req, "slug")) });
  }),
);

catalogRouter.get(
  "/catalog/offers/:id",
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getPublicOfferById(param(req, "id")) });
  }),
);

catalogRouter.get(
  "/catalog/compatibility/:variantId",
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.listCompatibility(param(req, "variantId")) });
  }),
);

catalogRouter.get(
  "/catalog/bundles",
  asyncHandler(async (_req, res) => {
    res.json({ data: await catalog.listPublicBundles() });
  }),
);

catalogRouter.get(
  "/catalog/bundles/:slug",
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getPublicBundle(param(req, "slug")) });
  }),
);

// ---------- Admin reads: categories / brands / models / variants (Bug H) ----------
catalogRouter.get(
  "/admin/categories",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const sort = parseSort(req, ["title", "createdAt", "sortOrder"], "createdAt");
    const { rows, total } = await catalog.listAdminCategories(
      {
        status: typeof req.query.status === "string" ? req.query.status : undefined,
        search: typeof req.query.search === "string" ? req.query.search : undefined,
      },
      sort,
      limit,
      offset,
    );
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/admin/categories/tree",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (_req, res) => {
    res.json({ data: await catalog.listCategoryTree() });
  }),
);

catalogRouter.get(
  "/admin/categories/:id",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getAdminCategory(param(req, "id")) });
  }),
);

catalogRouter.get(
  "/admin/categories/:id/attributes",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.listCategoryAttributes(param(req, "id")) });
  }),
);

catalogRouter.get(
  "/admin/brands",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const sort = parseSort(req, ["name", "createdAt"], "name", "asc");
    const { rows, total } = await catalog.listAdminBrands(
      { search: typeof req.query.search === "string" ? req.query.search : undefined },
      sort,
      limit,
      offset,
    );
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/admin/brands/:id",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getAdminBrand(param(req, "id")) });
  }),
);

catalogRouter.get(
  "/admin/models",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const sort = parseSort(req, ["name", "createdAt"], "name", "asc");
    const { rows, total } = await catalog.listAdminModels(
      {
        categoryId: typeof req.query.categoryId === "string" ? req.query.categoryId : undefined,
        brandId: typeof req.query.brandId === "string" ? req.query.brandId : undefined,
        status: typeof req.query.status === "string" ? req.query.status : undefined,
        search: typeof req.query.search === "string" ? req.query.search : undefined,
      },
      sort,
      limit,
      offset,
    );
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/admin/models/:id",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getAdminModel(param(req, "id")) });
  }),
);

catalogRouter.get(
  "/admin/variants",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const sort = parseSort(req, ["name", "sku", "createdAt"], "name", "asc");
    const { rows, total } = await catalog.listAdminVariants(
      {
        modelId: typeof req.query.modelId === "string" ? req.query.modelId : undefined,
        status: typeof req.query.status === "string" ? req.query.status : undefined,
        search: typeof req.query.search === "string" ? req.query.search : undefined,
      },
      sort,
      limit,
      offset,
    );
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/admin/variants/:id",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getAdminVariant(param(req, "id")) });
  }),
);

catalogRouter.get(
  "/admin/attributes",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const sort = parseSort(req, ["label", "key", "sortOrder", "createdAt"], "sortOrder", "asc");
    const { rows, total } = await catalog.listAdminAttributes(
      {
        groupId: typeof req.query.groupId === "string" ? req.query.groupId : undefined,
        type: typeof req.query.type === "string" ? req.query.type : undefined,
        search: typeof req.query.search === "string" ? req.query.search : undefined,
      },
      sort,
      limit,
      offset,
    );
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/admin/attributes/:id",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getAdminAttribute(param(req, "id")) });
  }),
);

catalogRouter.get(
  "/admin/attribute-groups",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const sort = parseSort(req, ["name", "sortOrder", "createdAt"], "sortOrder", "asc");
    const { rows, total } = await catalog.listAdminAttributeGroups(sort, limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/admin/attribute-groups/:id",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getAdminAttributeGroup(param(req, "id")) });
  }),
);

catalogRouter.get(
  "/admin/conditions",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const sort = parseSort(req, ["label", "code", "createdAt"], "label", "asc");
    const active = req.query.active === "true" ? true : req.query.active === "false" ? false : undefined;
    const { rows, total } = await catalog.listAdminConditions({ active }, sort, limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/admin/conditions/:id",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getAdminCondition(param(req, "id")) });
  }),
);

catalogRouter.get(
  "/admin/compatibility",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const { rows, total } = await catalog.listAdminCompatibility(
      { variantId: typeof req.query.variantId === "string" ? req.query.variantId : undefined },
      limit,
      offset,
    );
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/admin/bundles",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const sort = parseSort(req, ["name", "createdAt"], "name", "asc");
    const { rows, total } = await catalog.listAdminBundles(
      {
        status: typeof req.query.status === "string" ? req.query.status : undefined,
        search: typeof req.query.search === "string" ? req.query.search : undefined,
      },
      sort,
      limit,
      offset,
    );
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/admin/bundles/:id",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getAdminBundle(param(req, "id")) });
  }),
);

// ---------- Admin: categories / brands / models / variants ----------
catalogRouter.post(
  "/admin/categories",
  requireAuth,
  requirePermission("catalog.create"),
  asyncHandler(async (req, res) => {
    const input = createCategorySchema.parse(req.body);
    const row = await catalog.createCategory(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

catalogRouter.patch(
  "/admin/categories/:id",
  requireAuth,
  requirePermission("catalog.update"),
  asyncHandler(async (req, res) => {
    const input = updateCategorySchema.parse(req.body);
    res.json({ data: await catalog.updateCategory(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

catalogRouter.post(
  "/admin/categories/:id/archive",
  requireAuth,
  requirePermission("catalog.archive"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.archiveCategory(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

catalogRouter.post(
  "/admin/categories/:id/attributes",
  requireAuth,
  requirePermission("catalog.update"),
  asyncHandler(async (req, res) => {
    const input = assignCategoryAttributesSchema.parse(req.body);
    const rows = await catalog.assignCategoryAttributes(param(req, "id"), input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: rows });
  }),
);

catalogRouter.post(
  "/admin/brands",
  requireAuth,
  requirePermission("catalog.create"),
  asyncHandler(async (req, res) => {
    const input = createBrandSchema.parse(req.body);
    const row = await catalog.createBrand(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

catalogRouter.patch(
  "/admin/brands/:id",
  requireAuth,
  requirePermission("catalog.update"),
  asyncHandler(async (req, res) => {
    const input = updateBrandSchema.parse(req.body);
    res.json({ data: await catalog.updateBrand(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

catalogRouter.post(
  "/admin/models",
  requireAuth,
  requirePermission("catalog.create"),
  asyncHandler(async (req, res) => {
    const input = createModelSchema.parse(req.body);
    const row = await catalog.createModel(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

catalogRouter.patch(
  "/admin/models/:id",
  requireAuth,
  requirePermission("catalog.update"),
  asyncHandler(async (req, res) => {
    const input = updateModelSchema.parse(req.body);
    res.json({ data: await catalog.updateModel(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

catalogRouter.post(
  "/admin/variants",
  requireAuth,
  requirePermission("catalog.create"),
  asyncHandler(async (req, res) => {
    const input = createVariantSchema.parse(req.body);
    const row = await catalog.createVariant(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

catalogRouter.patch(
  "/admin/variants/:id",
  requireAuth,
  requirePermission("catalog.update"),
  asyncHandler(async (req, res) => {
    const input = updateVariantSchema.parse(req.body);
    res.json({ data: await catalog.updateVariant(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

// ---------- Admin: attributes / conditions ----------
catalogRouter.post(
  "/admin/attributes",
  requireAuth,
  requirePermission("catalog.create"),
  asyncHandler(async (req, res) => {
    const input = createAttributeSchema.parse(req.body);
    const row = await catalog.createAttribute(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

catalogRouter.patch(
  "/admin/attributes/:id",
  requireAuth,
  requirePermission("catalog.update"),
  asyncHandler(async (req, res) => {
    const input = updateAttributeSchema.parse(req.body);
    res.json({ data: await catalog.updateAttribute(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

catalogRouter.post(
  "/admin/attribute-groups",
  requireAuth,
  requirePermission("catalog.create"),
  asyncHandler(async (req, res) => {
    const input = createAttributeGroupSchema.parse(req.body);
    const row = await catalog.createAttributeGroup(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

catalogRouter.post(
  "/admin/conditions",
  requireAuth,
  requirePermission("catalog.create"),
  asyncHandler(async (req, res) => {
    const input = createConditionSchema.parse(req.body);
    const row = await catalog.createCondition(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

// ---------- Admin: typed attribute values ----------
catalogRouter.post(
  "/admin/models/:id/attributes",
  requireAuth,
  requirePermission("catalog.update"),
  asyncHandler(async (req, res) => {
    const input = setAttributeValuesSchema.parse(req.body);
    const rows = await catalog.setModelAttributes(param(req, "id"), input.values, req.userId ?? null, req.requestId);
    res.status(201).json({ data: rows });
  }),
);

catalogRouter.post(
  "/admin/variants/:id/attributes",
  requireAuth,
  requirePermission("catalog.update"),
  asyncHandler(async (req, res) => {
    const input = setAttributeValuesSchema.parse(req.body);
    const rows = await catalog.setVariantAttributes(param(req, "id"), input.values, req.userId ?? null, req.requestId);
    res.status(201).json({ data: rows });
  }),
);

catalogRouter.post(
  "/admin/units/:id/attributes",
  requireAuth,
  requirePermission("catalog.update"),
  asyncHandler(async (req, res) => {
    const input = setAttributeValuesSchema.parse(req.body);
    const rows = await catalog.setUnitAttributes(param(req, "id"), input.values, req.userId ?? null, req.requestId);
    res.status(201).json({ data: rows });
  }),
);

// ---------- Admin: listings ----------
catalogRouter.post(
  "/admin/listings",
  requireAuth,
  requirePermission("catalog.create"),
  asyncHandler(async (req, res) => {
    const input = createListingSchema.parse(req.body);
    const row = await catalog.createListing(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

catalogRouter.get(
  "/admin/listings",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const { limit, offset } = pagination(req);
    const { rows, total } = await catalog.listAdminListings(status, limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/admin/listings/scheduled",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination(req);
    const { rows, total } = await catalog.listScheduledListings(limit, offset);
    res.json({ data: rows, meta: pageMeta(total, limit, offset) });
  }),
);

catalogRouter.get(
  "/admin/listings/:id",
  requireAuth,
  requirePermission("catalog.read"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.getAdminListing(param(req, "id")) });
  }),
);

catalogRouter.patch(
  "/admin/listings/:id",
  requireAuth,
  requirePermission("catalog.update"),
  asyncHandler(async (req, res) => {
    // The shared AdminFormPage sends the record version only as an If-Match
    // header, never in the body — accept it as the version when the body
    // omits it, so the edit form can save. An explicit body version wins.
    const body = { ...(req.body as Record<string, unknown>) };
    if (body.version === undefined) {
      const headerVersion = Number(req.header("if-match"));
      if (Number.isInteger(headerVersion) && headerVersion > 0) body.version = headerVersion;
    }
    const input = updateListingSchema.parse(body);
    res.json({ data: await catalog.updateListing(param(req, "id"), input, req.userId ?? null, req.requestId) });
  }),
);

catalogRouter.post(
  "/admin/listings/:id/publish",
  requireAuth,
  requirePermission("catalog.publish"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.publishListing(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

catalogRouter.post(
  "/admin/listings/:id/unpublish",
  requireAuth,
  requirePermission("catalog.publish"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.unpublishListing(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

catalogRouter.post(
  "/admin/listings/:id/archive",
  requireAuth,
  requirePermission("catalog.archive"),
  asyncHandler(async (req, res) => {
    res.json({ data: await catalog.archiveListing(param(req, "id"), req.userId ?? null, req.requestId) });
  }),
);

// ---------- Admin: compatibility / bundles ----------
catalogRouter.post(
  "/admin/compatibility",
  requireAuth,
  requirePermission("catalog.create"),
  asyncHandler(async (req, res) => {
    const input = createCompatibilitySchema.parse(req.body);
    const row = await catalog.createCompatibility(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

catalogRouter.post(
  "/admin/bundles",
  requireAuth,
  requirePermission("catalog.create"),
  asyncHandler(async (req, res) => {
    const input = createBundleSchema.parse(req.body);
    const row = await catalog.createBundle(input, req.userId ?? null, req.requestId);
    res.status(201).json({ data: row });
  }),
);

import { Router } from "express";
import { asyncHandler, pageMeta, pagination } from "../../lib/http";
import { requireAuth, requirePermission } from "../../middleware/auth";
import {
  createBanner,
  createBlog,
  createBlogCategory,
  createFaq,
  createNotificationTemplate,
  createPage,
  createPolicyVersion,
  createRedirect,
  getAdminPage,
  getBanner,
  getBlog,
  getBlogCategory,
  getFaq,
  getHomepage,
  getLatestPolicy,
  getNavigation,
  getNotificationTemplate,
  getPolicyVersion,
  getPublishedBlog,
  getPublishedFaq,
  getPublishedPage,
  getRedirect,
  listBanners,
  listBlogCategories,
  listPublishedPages,
  listBlogsAdmin,
  listFaqsAdmin,
  listNotificationTemplates,
  listPages,
  listPolicyVersions,
  listPublishedBlogs,
  listPublishedFaqs,
  listRedirects,
  listSeo,
  publishBlog,
  publishPage,
  setBannerStatus,
  updateBanner,
  updateBlog,
  updateFaq,
  updatePage,
  upsertSeo,
} from "./service";
import {
  bannerPatchSchema,
  bannerSchema,
  blogCategorySchema,
  blogPatchSchema,
  blogSchema,
  faqPatchSchema,
  faqSchema,
  notificationTemplateSchema,
  pagePatchSchema,
  pageSchema,
  policyVersionSchema,
  redirectSchema,
  seoSchema,
} from "./schemas";

export const cmsRouter = Router();

// ---------- Public ----------
cmsRouter.get("/content/pages", asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listPublishedPages(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

cmsRouter.get("/content/pages/:slug", asyncHandler(async (req, res) => {
  res.json({ data: await getPublishedPage(req.params.slug as string) });
}));

cmsRouter.get("/content/blogs", asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listPublishedBlogs(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

cmsRouter.get("/content/blogs/:slug", asyncHandler(async (req, res) => {
  res.json({ data: await getPublishedBlog(req.params.slug as string) });
}));

cmsRouter.get("/content/faqs", asyncHandler(async (_req, res) => {
  res.json({ data: await listPublishedFaqs() });
}));

cmsRouter.get("/content/faqs/:slug", asyncHandler(async (req, res) => {
  res.json({ data: await getPublishedFaq(req.params.slug as string) });
}));

cmsRouter.get("/content/navigation", asyncHandler(async (_req, res) => {
  res.json({ data: await getNavigation() });
}));

cmsRouter.get("/content/homepage", asyncHandler(async (_req, res) => {
  res.json({ data: await getHomepage() });
}));

cmsRouter.get("/content/policies/:type", asyncHandler(async (req, res) => {
  res.json({ data: await getLatestPolicy((req.params.type as string).toUpperCase()) });
}));

// ---------- Admin: pages ----------
cmsRouter.get("/admin/pages", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listPages(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

cmsRouter.get("/admin/pages/:id", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getAdminPage(req.params.id as string) });
}));

cmsRouter.post("/admin/pages", requireAuth, requirePermission("content.create"), asyncHandler(async (req, res) => {
  const body = pageSchema.parse(req.body);
  res.status(201).json({ data: await createPage(body, req.userId as string, req.requestId) });
}));

cmsRouter.patch("/admin/pages/:id", requireAuth, requirePermission("content.update"), asyncHandler(async (req, res) => {
  const body = pagePatchSchema.parse(req.body);
  res.json({ data: await updatePage(req.params.id as string, body, req.userId as string, req.requestId) });
}));

cmsRouter.post("/admin/pages/:id/publish", requireAuth, requirePermission("content.publish"), asyncHandler(async (req, res) => {
  res.json({ data: await publishPage(req.params.id as string, req.userId as string, req.requestId) });
}));

// ---------- Admin: banners ----------
cmsRouter.get("/admin/banners", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listBanners(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

cmsRouter.get("/admin/banners/:id", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getBanner(req.params.id as string) });
}));

cmsRouter.post("/admin/banners", requireAuth, requirePermission("content.create"), asyncHandler(async (req, res) => {
  const body = bannerSchema.parse(req.body);
  res.status(201).json({ data: await createBanner(body, req.userId as string, req.requestId) });
}));

cmsRouter.patch("/admin/banners/:id", requireAuth, requirePermission("content.update"), asyncHandler(async (req, res) => {
  const body = bannerPatchSchema.parse(req.body);
  res.json({ data: await updateBanner(req.params.id as string, body, req.userId as string, req.requestId) });
}));

cmsRouter.post("/admin/banners/:id/publish", requireAuth, requirePermission("content.publish"), asyncHandler(async (req, res) => {
  res.json({ data: await setBannerStatus(req.params.id as string, true, req.userId as string, req.requestId) });
}));

cmsRouter.post("/admin/banners/:id/unpublish", requireAuth, requirePermission("content.publish"), asyncHandler(async (req, res) => {
  res.json({ data: await setBannerStatus(req.params.id as string, false, req.userId as string, req.requestId) });
}));

// ---------- Admin: FAQs ----------
cmsRouter.get("/admin/faqs", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listFaqsAdmin(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

cmsRouter.get("/admin/faqs/:id", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getFaq(req.params.id as string) });
}));

cmsRouter.post("/admin/faqs", requireAuth, requirePermission("content.create"), asyncHandler(async (req, res) => {
  const body = faqSchema.parse(req.body);
  res.status(201).json({ data: await createFaq(body, req.userId as string, req.requestId) });
}));

cmsRouter.patch("/admin/faqs/:id", requireAuth, requirePermission("content.update"), asyncHandler(async (req, res) => {
  const body = faqPatchSchema.parse(req.body);
  res.json({ data: await updateFaq(req.params.id as string, body, req.userId as string, req.requestId) });
}));

// ---------- Admin: blogs & categories ----------
cmsRouter.get("/admin/blog-categories", requireAuth, requirePermission("content.read"), asyncHandler(async (_req, res) => {
  res.json({ data: await listBlogCategories() });
}));

cmsRouter.get("/admin/blog-categories/:id", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getBlogCategory(req.params.id as string) });
}));

cmsRouter.post("/admin/blog-categories", requireAuth, requirePermission("content.create"), asyncHandler(async (req, res) => {
  const body = blogCategorySchema.parse(req.body);
  res.status(201).json({ data: await createBlogCategory(body, req.userId as string, req.requestId) });
}));

cmsRouter.get("/admin/blogs", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listBlogsAdmin(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

cmsRouter.get("/admin/blogs/:id", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getBlog(req.params.id as string) });
}));

cmsRouter.post("/admin/blogs", requireAuth, requirePermission("content.create"), asyncHandler(async (req, res) => {
  const body = blogSchema.parse(req.body);
  res.status(201).json({ data: await createBlog(body, req.userId as string, req.requestId) });
}));

cmsRouter.patch("/admin/blogs/:id", requireAuth, requirePermission("content.update"), asyncHandler(async (req, res) => {
  const body = blogPatchSchema.parse(req.body);
  res.json({ data: await updateBlog(req.params.id as string, body, req.userId as string, req.requestId) });
}));

cmsRouter.post("/admin/blogs/:id/publish", requireAuth, requirePermission("content.publish"), asyncHandler(async (req, res) => {
  res.json({ data: await publishBlog(req.params.id as string, req.userId as string, req.requestId) });
}));

// ---------- Admin: policy versions, SEO, redirects, templates ----------
cmsRouter.get("/admin/policy-versions", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listPolicyVersions(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

cmsRouter.get("/admin/policy-versions/:id", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getPolicyVersion(req.params.id as string) });
}));

cmsRouter.post("/admin/policy-versions", requireAuth, requirePermission("content.create"), asyncHandler(async (req, res) => {
  const body = policyVersionSchema.parse(req.body);
  res.status(201).json({ data: await createPolicyVersion(body, req.userId as string, req.requestId) });
}));

cmsRouter.get("/admin/seo", requireAuth, requirePermission("content.read"), asyncHandler(async (_req, res) => {
  res.json({ data: await listSeo() });
}));

cmsRouter.post("/admin/seo", requireAuth, requirePermission("content.create"), asyncHandler(async (req, res) => {
  const body = seoSchema.parse(req.body);
  res.json({ data: await upsertSeo(body, req.userId as string, req.requestId) });
}));

cmsRouter.get("/admin/redirects", requireAuth, requirePermission("content.read"), asyncHandler(async (_req, res) => {
  res.json({ data: await listRedirects() });
}));

cmsRouter.get("/admin/redirects/:id", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getRedirect(req.params.id as string) });
}));

cmsRouter.post("/admin/redirects", requireAuth, requirePermission("content.create"), asyncHandler(async (req, res) => {
  const body = redirectSchema.parse(req.body);
  res.status(201).json({ data: await createRedirect(body, req.userId as string, req.requestId) });
}));

cmsRouter.get("/admin/notification-templates", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  const { limit, offset } = pagination(req);
  const { rows, total } = await listNotificationTemplates(limit, offset);
  res.json({ data: rows, meta: pageMeta(total, limit, offset) });
}));

cmsRouter.get("/admin/notification-templates/:id", requireAuth, requirePermission("content.read"), asyncHandler(async (req, res) => {
  res.json({ data: await getNotificationTemplate(req.params.id as string) });
}));

cmsRouter.post("/admin/notification-templates", requireAuth, requirePermission("content.create"), asyncHandler(async (req, res) => {
  const body = notificationTemplateSchema.parse(req.body);
  res.status(201).json({ data: await createNotificationTemplate(body, req.userId as string, req.requestId) });
}));

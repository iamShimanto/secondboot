import { prisma } from "../../lib/prisma";
import { conflict, notFound } from "../../lib/http";
import { auditLog } from "../../lib/audit";
import { sanitizeRichText } from "../../lib/validate";
import type {
  BannerInput,
  BannerPatchInput,
  BlogCategoryInput,
  BlogInput,
  BlogPatchInput,
  FaqInput,
  FaqPatchInput,
  NotificationTemplateInput,
  PageInput,
  PagePatchInput,
  PolicyVersionInput,
  RedirectInput,
  SeoInput,
} from "./schemas";

// ---------- Public ----------

/** Public index of published CMS pages: slug/title/updatedAt only (no body). */
export async function listPublishedPages(limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.cMSPage.findMany({
      where: { status: "PUBLISHED" },
      select: { slug: true, title: true, updatedAt: true },
      orderBy: { title: "asc" },
      take: limit,
      skip: offset,
    }),
    prisma.cMSPage.count({ where: { status: "PUBLISHED" } }),
  ]);
  return { rows, total };
}

export async function getPublishedPage(slug: string) {
  const page = await prisma.cMSPage.findUnique({
    where: { slug },
    include: { revisions: { orderBy: { version: "desc" }, take: 1 } },
  });
  if (!page || page.status !== "PUBLISHED") throw notFound("Page not found");
  const revision = page.revisions[0];
  if (!revision) throw notFound("Page has no content");
  return { id: page.id, slug: page.slug, title: page.title, status: page.status, version: revision.version, bodyHtml: revision.bodyHtml, updatedAt: page.updatedAt };
}

export async function listPublishedBlogs(limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.blogPost.findMany({ where: { status: "PUBLISHED" }, include: { category: { select: { id: true, slug: true, name: true } } }, orderBy: { publishedAt: "desc" }, take: limit, skip: offset }),
    prisma.blogPost.count({ where: { status: "PUBLISHED" } }),
  ]);
  return { rows, total };
}

export async function getPublishedBlog(slug: string) {
  const post = await prisma.blogPost.findUnique({ where: { slug }, include: { category: { select: { id: true, slug: true, name: true } } } });
  if (!post || post.status !== "PUBLISHED") throw notFound("Blog post not found");
  return post;
}

export async function listPublishedFaqs() {
  return prisma.fAQ.findMany({ where: { status: "PUBLISHED" }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
}

/** Single published FAQ by id or by slugified question (FAQ has no slug column). */
export async function getPublishedFaq(slugOrId: string) {
  if (/^[0-9a-f-]{36}$/i.test(slugOrId)) {
    const byId = await prisma.fAQ.findUnique({ where: { id: slugOrId } });
    if (!byId || byId.status !== "PUBLISHED") throw notFound("FAQ not found");
    return byId;
  }
  const slugify = (s: string) =>
    s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const faqs = await prisma.fAQ.findMany({ where: { status: "PUBLISHED" } });
  const found = faqs.find((f) => slugify(f.question) === slugOrId);
  if (!found) throw notFound("FAQ not found");
  return found;
}

export async function getNavigation() {
  return prisma.navigationItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
}

export async function getHomepage() {
  const now = new Date();
  const [sections, banners] = await Promise.all([
    prisma.homepageSection.findMany({ where: { status: "PUBLISHED" }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    prisma.banner.findMany({
      where: {
        status: "PUBLISHED",
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  // EndsAt window cannot be expressed in the same OR above without nesting; filter in code.
  return { sections, banners: banners.filter((b) => !b.endsAt || b.endsAt >= now) };
}

export async function getLatestPolicy(type: string) {
  const version = await prisma.policyVersion.findFirst({ where: { type }, orderBy: { version: "desc" } });
  if (!version) throw notFound("Policy not found");
  return version;
}

// ---------- Admin: pages ----------

export async function listPages(limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.cMSPage.findMany({ include: { revisions: { orderBy: { version: "desc" }, take: 1, select: { version: true, createdAt: true } } }, orderBy: { updatedAt: "desc" }, take: limit, skip: offset }),
    prisma.cMSPage.count(),
  ]);
  return { rows, total };
}

// Admin single-read (Bug H pattern): the edit form GETs the same endpoint it
// PATCHes, so every PATCHable CMS resource needs its :id read.
export async function getAdminPage(id: string) {
  const page = await prisma.cMSPage.findUnique({ where: { id }, include: { revisions: { orderBy: { version: "desc" }, take: 1 } } });
  if (!page) throw notFound("Page not found");
  return page;
}

export async function createPage(input: PageInput, actorId: string, requestId: string) {
  const existing = await prisma.cMSPage.findUnique({ where: { slug: input.slug } });
  if (existing) throw conflict(`Page slug ${input.slug} already exists`);
  const page = await prisma.cMSPage.create({
    data: {
      slug: input.slug,
      title: input.title,
      status: "DRAFT",
      revisions: { create: { bodyHtml: sanitizeRichText(input.bodyHtml), version: 1, createdById: actorId } },
    },
    include: { revisions: true },
  });
  await auditLog({ actorId, action: "page.create", entityType: "CMSPage", entityId: page.id, diff: { slug: input.slug, title: input.title }, requestId });
  return page;
}

export async function updatePage(id: string, input: PagePatchInput, actorId: string, requestId: string) {
  const page = await prisma.cMSPage.findUnique({ where: { id }, include: { revisions: { orderBy: { version: "desc" }, take: 1 } } });
  if (!page) throw notFound("Page not found");
  const latest = page.revisions[0];
  const nextVersion = (latest?.version ?? 0) + 1;
  const bodyHtml = input.bodyHtml !== undefined ? sanitizeRichText(input.bodyHtml) : (latest?.bodyHtml ?? "");
  const updated = await prisma.cMSPage.update({
    where: { id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      revisions: { create: { bodyHtml, version: nextVersion, createdById: actorId } },
    },
    include: { revisions: { orderBy: { version: "desc" }, take: 1 } },
  });
  await auditLog({ actorId, action: "page.update", entityType: "CMSPage", entityId: id, diff: { version: nextVersion }, requestId });
  return updated;
}

export async function publishPage(id: string, actorId: string, requestId: string) {
  const page = await prisma.cMSPage.findUnique({ where: { id } });
  if (!page) throw notFound("Page not found");
  if (page.status !== "DRAFT" && page.status !== "SCHEDULED") throw conflict(`Only a DRAFT page can be published (current: ${page.status})`);
  const updated = await prisma.cMSPage.update({ where: { id }, data: { status: "PUBLISHED" } });
  await auditLog({ actorId, action: "page.publish", entityType: "CMSPage", entityId: id, diff: { slug: page.slug, status: "PUBLISHED" }, requestId });
  return updated;
}

// ---------- Admin: banners ----------

export async function listBanners(limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.banner.findMany({ orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.banner.count(),
  ]);
  return { rows, total };
}

export async function getBanner(id: string) {
  const banner = await prisma.banner.findUnique({ where: { id } });
  if (!banner) throw notFound("Banner not found");
  return banner;
}

export async function createBanner(input: BannerInput, actorId: string, requestId: string) {
  const created = await prisma.banner.create({
    data: {
      title: input.title,
      imageKey: input.imageKey,
      linkUrl: input.linkUrl,
      position: input.position ?? "HOME_HERO",
      startsAt: input.startsAt ? new Date(input.startsAt) : null,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
      status: "DRAFT",
    },
  });
  await auditLog({ actorId, action: "banner.create", entityType: "Banner", entityId: created.id, diff: { title: input.title }, requestId });
  return created;
}

export async function updateBanner(id: string, input: BannerPatchInput, actorId: string, requestId: string) {
  const banner = await prisma.banner.findUnique({ where: { id } });
  if (!banner) throw notFound("Banner not found");
  const updated = await prisma.banner.update({
    where: { id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.imageKey !== undefined ? { imageKey: input.imageKey } : {}),
      ...(input.linkUrl !== undefined ? { linkUrl: input.linkUrl } : {}),
      ...(input.position !== undefined ? { position: input.position } : {}),
      ...(input.startsAt !== undefined ? { startsAt: new Date(input.startsAt) } : {}),
      ...(input.endsAt !== undefined ? { endsAt: new Date(input.endsAt) } : {}),
    },
  });
  await auditLog({ actorId, action: "banner.update", entityType: "Banner", entityId: id, diff: { title: updated.title }, requestId });
  return updated;
}

export async function setBannerStatus(id: string, publish: boolean, actorId: string, requestId: string) {
  const banner = await prisma.banner.findUnique({ where: { id } });
  if (!banner) throw notFound("Banner not found");
  if (publish && banner.status === "PUBLISHED") throw conflict("Banner is already published");
  if (!publish && banner.status !== "PUBLISHED") throw conflict("Banner is not published");
  const updated = await prisma.banner.update({ where: { id }, data: { status: publish ? "PUBLISHED" : "DRAFT" } });
  await auditLog({ actorId, action: publish ? "banner.publish" : "banner.unpublish", entityType: "Banner", entityId: id, diff: { status: updated.status }, requestId });
  return updated;
}

// ---------- Admin: FAQs ----------

export async function listFaqsAdmin(limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.fAQ.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], take: limit, skip: offset }),
    prisma.fAQ.count(),
  ]);
  return { rows, total };
}

export async function getFaq(id: string) {
  const faq = await prisma.fAQ.findUnique({ where: { id } });
  if (!faq) throw notFound("FAQ not found");
  return faq;
}

export async function createFaq(input: FaqInput, actorId: string, requestId: string) {
  const created = await prisma.fAQ.create({ data: { question: input.question, answer: input.answer, category: input.category, sortOrder: input.sortOrder ?? 0, status: input.status ?? "PUBLISHED" } });
  await auditLog({ actorId, action: "faq.create", entityType: "FAQ", entityId: created.id, diff: { question: input.question }, requestId });
  return created;
}

export async function updateFaq(id: string, input: FaqPatchInput, actorId: string, requestId: string) {
  const faq = await prisma.fAQ.findUnique({ where: { id } });
  if (!faq) throw notFound("FAQ not found");
  const updated = await prisma.fAQ.update({ where: { id }, data: { ...input } });
  await auditLog({ actorId, action: "faq.update", entityType: "FAQ", entityId: id, diff: { question: updated.question }, requestId });
  return updated;
}

// ---------- Admin: blogs & categories ----------

export async function listBlogCategories() {
  return prisma.blogCategory.findMany({ orderBy: { name: "asc" } });
}

export async function getBlogCategory(id: string) {
  const category = await prisma.blogCategory.findUnique({ where: { id } });
  if (!category) throw notFound("Blog category not found");
  return category;
}

export async function createBlogCategory(input: BlogCategoryInput, actorId: string, requestId: string) {
  const existing = await prisma.blogCategory.findUnique({ where: { slug: input.slug } });
  if (existing) throw conflict(`Blog category slug ${input.slug} already exists`);
  const created = await prisma.blogCategory.create({ data: input });
  await auditLog({ actorId, action: "blog_category.create", entityType: "BlogCategory", entityId: created.id, diff: { slug: input.slug }, requestId });
  return created;
}

export async function listBlogsAdmin(limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.blogPost.findMany({ include: { category: { select: { id: true, slug: true, name: true } } }, orderBy: { createdAt: "desc" }, take: limit, skip: offset }),
    prisma.blogPost.count(),
  ]);
  return { rows, total };
}

export async function getBlog(id: string) {
  const post = await prisma.blogPost.findUnique({ where: { id }, include: { category: { select: { id: true, slug: true, name: true } } } });
  if (!post) throw notFound("Blog post not found");
  return post;
}

export async function createBlog(input: BlogInput, actorId: string, requestId: string) {
  const existing = await prisma.blogPost.findUnique({ where: { slug: input.slug } });
  if (existing) throw conflict(`Blog slug ${input.slug} already exists`);
  if (input.categoryId) {
    const category = await prisma.blogCategory.findUnique({ where: { id: input.categoryId } });
    if (!category) throw notFound("Blog category not found");
  }
  const created = await prisma.blogPost.create({
    data: { slug: input.slug, title: input.title, bodyHtml: input.bodyHtml ? sanitizeRichText(input.bodyHtml) : null, categoryId: input.categoryId ?? null, status: "DRAFT" },
  });
  await auditLog({ actorId, action: "blog.create", entityType: "BlogPost", entityId: created.id, diff: { slug: input.slug }, requestId });
  return created;
}

export async function updateBlog(id: string, input: BlogPatchInput, actorId: string, requestId: string) {
  const post = await prisma.blogPost.findUnique({ where: { id } });
  if (!post) throw notFound("Blog post not found");
  if (input.categoryId) {
    const category = await prisma.blogCategory.findUnique({ where: { id: input.categoryId } });
    if (!category) throw notFound("Blog category not found");
  }
  const updated = await prisma.blogPost.update({
    where: { id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.bodyHtml !== undefined ? { bodyHtml: sanitizeRichText(input.bodyHtml) } : {}),
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
    },
  });
  await auditLog({ actorId, action: "blog.update", entityType: "BlogPost", entityId: id, diff: { slug: post.slug }, requestId });
  return updated;
}

export async function publishBlog(id: string, actorId: string, requestId: string) {
  const post = await prisma.blogPost.findUnique({ where: { id } });
  if (!post) throw notFound("Blog post not found");
  if (post.status === "PUBLISHED") throw conflict("Blog post is already published");
  const updated = await prisma.blogPost.update({ where: { id }, data: { status: "PUBLISHED", publishedAt: new Date() } });
  await auditLog({ actorId, action: "blog.publish", entityType: "BlogPost", entityId: id, diff: { slug: post.slug, status: "PUBLISHED" }, requestId });
  return updated;
}

// ---------- Admin: policy versions, SEO, redirects, templates ----------

export async function listPolicyVersions(limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.policyVersion.findMany({ orderBy: [{ type: "asc" }, { version: "desc" }], take: limit, skip: offset }),
    prisma.policyVersion.count(),
  ]);
  return { rows, total };
}

export async function getPolicyVersion(id: string) {
  const version = await prisma.policyVersion.findUnique({ where: { id } });
  if (!version) throw notFound("Policy version not found");
  return version;
}

export async function createPolicyVersion(input: PolicyVersionInput, actorId: string, requestId: string) {
  const latest = await prisma.policyVersion.findFirst({ where: { type: input.type }, orderBy: { version: "desc" } });
  const version = (latest?.version ?? 0) + 1;
  const created = await prisma.policyVersion.create({
    data: { type: input.type, version, bodyHtml: sanitizeRichText(input.bodyHtml), effectiveAt: new Date() },
  });
  await auditLog({ actorId, action: "policy_version.create", entityType: "PolicyVersion", entityId: created.id, diff: { type: input.type, version }, requestId });
  return created;
}

export async function upsertSeo(input: SeoInput, actorId: string, requestId: string) {
  const record = await prisma.sEORecord.upsert({
    where: { path: input.path },
    update: { title: input.title, description: input.description, canonicalUrl: input.canonicalUrl },
    create: { path: input.path, title: input.title, description: input.description, canonicalUrl: input.canonicalUrl },
  });
  await auditLog({ actorId, action: "seo.upsert", entityType: "SEORecord", entityId: record.id, diff: { path: input.path }, requestId });
  return record;
}

export async function listSeo() {
  return prisma.sEORecord.findMany({ orderBy: { path: "asc" } });
}

export async function createRedirect(input: RedirectInput, actorId: string, requestId: string) {
  const existing = await prisma.slugRedirect.findUnique({ where: { fromSlug: input.fromSlug } });
  if (existing) throw conflict(`Redirect from ${input.fromSlug} already exists`);
  const created = await prisma.slugRedirect.create({ data: input });
  await auditLog({ actorId, action: "redirect.create", entityType: "SlugRedirect", entityId: created.id, diff: { fromSlug: input.fromSlug, toSlug: input.toSlug }, requestId });
  return created;
}

export async function listRedirects() {
  return prisma.slugRedirect.findMany({ orderBy: { createdAt: "desc" } });
}

export async function getRedirect(id: string) {
  const redirect = await prisma.slugRedirect.findUnique({ where: { id } });
  if (!redirect) throw notFound("Redirect not found");
  return redirect;
}

export async function listNotificationTemplates(limit: number, offset: number) {
  const [rows, total] = await Promise.all([
    prisma.notificationTemplate.findMany({ orderBy: { key: "asc" }, take: limit, skip: offset }),
    prisma.notificationTemplate.count(),
  ]);
  return { rows, total };
}

export async function getNotificationTemplate(id: string) {
  const template = await prisma.notificationTemplate.findUnique({ where: { id } });
  if (!template) throw notFound("Notification template not found");
  return template;
}

export async function createNotificationTemplate(input: NotificationTemplateInput, actorId: string, requestId: string) {
  const existing = await prisma.notificationTemplate.findUnique({ where: { key: input.key } });
  if (existing) throw conflict(`Notification template ${input.key} already exists`);
  const created = await prisma.notificationTemplate.create({
    data: { key: input.key, channel: input.channel, subject: input.subject, body: input.body, version: input.version ?? 1 },
  });
  await auditLog({ actorId, action: "notification_template.create", entityType: "NotificationTemplate", entityId: created.id, diff: { key: input.key }, requestId });
  return created;
}

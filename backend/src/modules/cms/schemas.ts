import { z } from "zod";

export const pageSchema = z.object({
  slug: z.string().trim().min(1).max(200).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase kebab-case"),
  title: z.string().trim().min(1).max(300),
  bodyHtml: z.string().min(1),
});

export const pagePatchSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  bodyHtml: z.string().min(1).optional(),
});

export const bannerSchema = z.object({
  title: z.string().trim().min(1).max(300),
  imageKey: z.string().trim().max(500).optional(),
  linkUrl: z.string().trim().url().max(1000).optional(),
  position: z.string().trim().min(1).max(100).optional(),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
});

export const bannerPatchSchema = bannerSchema.partial();

export const faqSchema = z.object({
  question: z.string().trim().min(1).max(500),
  answer: z.string().trim().min(1),
  category: z.string().trim().max(100).optional(),
  sortOrder: z.number().int().optional(),
  status: z.enum(["DRAFT", "SCHEDULED", "PUBLISHED", "ARCHIVED"]).optional(),
});

export const faqPatchSchema = faqSchema.partial();

export const blogCategorySchema = z.object({
  slug: z.string().trim().min(1).max(200).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase kebab-case"),
  name: z.string().trim().min(1).max(200),
});

export const blogSchema = z.object({
  slug: z.string().trim().min(1).max(200).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase kebab-case"),
  title: z.string().trim().min(1).max(300),
  bodyHtml: z.string().optional(),
  categoryId: z.string().uuid().optional(),
});

export const blogPatchSchema = blogSchema.partial().omit({ slug: true });

export const policyVersionSchema = z.object({
  type: z.enum(["TERMS", "PRIVACY", "RETURN", "WARRANTY", "SHIPPING"]),
  bodyHtml: z.string().min(1),
});

export const seoSchema = z.object({
  path: z.string().trim().min(1).max(500),
  title: z.string().trim().max(300).optional(),
  description: z.string().trim().max(1000).optional(),
  canonicalUrl: z.string().trim().url().max(1000).optional(),
});

export const redirectSchema = z.object({
  fromSlug: z.string().trim().min(1).max(500),
  toSlug: z.string().trim().min(1).max(500),
});

export const notificationTemplateSchema = z.object({
  key: z.string().trim().min(1).max(200),
  channel: z.enum(["EMAIL", "SMS", "IN_APP"]),
  subject: z.string().trim().max(500).optional(),
  body: z.string().min(1),
  version: z.number().int().positive().optional(),
});

export type PageInput = z.infer<typeof pageSchema>;
export type PagePatchInput = z.infer<typeof pagePatchSchema>;
export type BannerInput = z.infer<typeof bannerSchema>;
export type BannerPatchInput = z.infer<typeof bannerPatchSchema>;
export type FaqInput = z.infer<typeof faqSchema>;
export type FaqPatchInput = z.infer<typeof faqPatchSchema>;
export type BlogCategoryInput = z.infer<typeof blogCategorySchema>;
export type BlogInput = z.infer<typeof blogSchema>;
export type BlogPatchInput = z.infer<typeof blogPatchSchema>;
export type PolicyVersionInput = z.infer<typeof policyVersionSchema>;
export type SeoInput = z.infer<typeof seoSchema>;
export type RedirectInput = z.infer<typeof redirectSchema>;
export type NotificationTemplateInput = z.infer<typeof notificationTemplateSchema>;

import type { MetadataRoute } from "next";
import { getJson } from "@/lib/server-fetch";

const PUBLIC_STATIC = [
  "",
  "/products",
  "/categories",
  "/brands",
  "/collections",
  "/deals",
  "/new-arrivals",
  "/refurbished",
  "/pre-owned",
  "/open-box",
  "/bundles",
  "/guides",
  "/blog",
  "/about",
  "/contact",
  "/help",
  "/faq",
  "/shipping-policy",
  "/return-policy",
  "/warranty-policy",
  "/privacy-policy",
  "/terms",
  "/accessibility",
  "/condition-guide",
  "/inspection-guide",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const entries: MetadataRoute.Sitemap = PUBLIC_STATIC.map((p) => ({
    url: `${base}${p || "/"}`,
    lastModified: new Date(),
    changeFrequency: p === "" ? "daily" : "weekly",
    priority: p === "" ? 1 : 0.7,
  }));
  // Only published, indexable products/categories from the API.
  const [products, cats] = await Promise.all([
    getJson<{ data: { slug: string; updatedAt?: string }[] }>("/catalog/products?limit=500"),
    getJson<{ data: { slug: string; updatedAt?: string }[] }>("/catalog/categories?limit=200"),
  ]);
  for (const p of products?.data ?? []) {
    entries.push({
      url: `${base}/products/${p.slug}`,
      lastModified: p.updatedAt ? new Date(p.updatedAt) : new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    });
  }
  for (const c of cats?.data ?? []) {
    entries.push({
      url: `${base}/categories/${c.slug}`,
      lastModified: c.updatedAt ? new Date(c.updatedAt) : new Date(),
      changeFrequency: "weekly",
      priority: 0.6,
    });
  }
  return entries;
}

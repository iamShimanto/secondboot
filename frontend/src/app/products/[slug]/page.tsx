import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ProductDetail from "@/components/product-detail";
import { getJson } from "@/lib/server-fetch";
import { normalizeProduct, type Product } from "@/lib/types";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const res = await getJson<{ data: Product }>(`/catalog/products/${slug}`);
  const raw = res?.data;
  if (!raw) return { title: "Product not found" };
  const p = normalizeProduct(raw);
  return {
    title: p.name ?? p.slug,
    description: p.description ?? undefined,
    alternates: { canonical: `/products/${p.slug}` },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const res = await getJson<{ data: Product }>(`/catalog/products/${slug}`);
  const p = res?.data;
  if (res === null) {
    // Backend unreachable — render the client detail component in error mode.
    return <ProductDetail slug={slug} serverProduct={null} unavailable />;
  }
  if (!p) notFound();
  return <ProductDetail slug={slug} serverProduct={p} />;
}

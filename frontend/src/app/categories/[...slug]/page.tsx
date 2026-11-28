import { Suspense } from "react";
import type { Metadata } from "next";
import CatalogPage from "@/components/catalog-page";
import { LoadingSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Category" };

export default async function CategoryDetailPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const path = slug.join("/");
  const title = slug[slug.length - 1]?.replace(/-/g, " ") ?? "Category";
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={6} /></div>}>
      <CatalogPage
        title={title.charAt(0).toUpperCase() + title.slice(1)}
        endpoint={`/catalog/products?category=${encodeURIComponent(path)}`}
      />
    </Suspense>
  );
}

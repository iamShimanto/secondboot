import { Suspense } from "react";
import type { Metadata } from "next";
import CatalogPage from "@/components/catalog-page";
import { LoadingSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Brand" };

export default async function BrandDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={6} /></div>}>
      <CatalogPage
        title={slug.replace(/-/g, " ")}
        endpoint={`/catalog/products?brand=${encodeURIComponent(slug)}`}
      />
    </Suspense>
  );
}

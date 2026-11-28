import { Suspense } from "react";
import type { Metadata } from "next";
import CatalogPage from "@/components/catalog-page";
import { LoadingSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "All products" };

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={6} /></div>}>
      <CatalogPage title="All products" endpoint="/catalog/products" />
    </Suspense>
  );
}

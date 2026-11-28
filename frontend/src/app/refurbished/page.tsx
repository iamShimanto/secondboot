import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import CatalogPage from "@/components/catalog-page";

export const metadata: Metadata = { title: "Refurbished" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <CatalogPage title="Refurbished" endpoint="/catalog/products?condition=refurbished" condition="refurbished" />
    </Suspense>  );
}

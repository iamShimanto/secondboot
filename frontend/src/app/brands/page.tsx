import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { PublicList } from "@/components/templates";

export const metadata: Metadata = { title: "Brands" };

export default function BrandsPage() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <PublicList
      title="Brands"
      intro="Shop by brand. Only brands with published devices are listed."
      endpoint="/catalog/brands"
      emptyTitle="No brands published yet"
      emptyBody="Brands appear here once devices are published."
      renderKind="tile"
      itemHref="/brands/{slug}"
      />
    </Suspense>
  );
}

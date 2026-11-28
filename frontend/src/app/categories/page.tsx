import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { PublicList } from "@/components/templates";

export const metadata: Metadata = { title: "Categories" };

export default function CategoriesPage() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <PublicList
      title="Categories"
      intro="Browse every device category — from phones and laptops to monitors, cameras and components."
      endpoint="/catalog/categories"
      emptyTitle="No categories published yet"
      emptyBody="Categories appear here once the catalogue is published."
      renderKind="tile"
      itemHref="/categories/{slug}"
      />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Bundles" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Bundles" endpoint="/admin/bundles" permission="bundles.read" columns={[{ key: "title", label: "Bundle" }, { key: "status", label: "Status" }, { key: "priceMinor", label: "Price" }, { key: "updatedAt", label: "Updated" }]} newHref="/admin/bundles/new" detailHref="/admin/bundles/{id}" />
    </Suspense>  );
}

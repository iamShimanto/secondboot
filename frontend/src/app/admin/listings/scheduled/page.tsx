import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Scheduled" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Scheduled" endpoint="/admin/listings/scheduled" permission="listings.read" columns={[{ key: "title", label: "Listing" }, { key: "variant", label: "Variant" }, { key: "status", label: "Status" }, { key: "priceMinor", label: "Price" }, { key: "updatedAt", label: "Updated" }]} detailHref="/admin/listings/{id}" />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Listings" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Listings" endpoint="/admin/listings" permission="listings.read" columns={[{ key: "name", label: "Offer" }, { key: "condition", label: "Condition" }, { key: "priceMinor", label: "Price" }, { key: "status", label: "Status" }, { key: "updatedAt", label: "Updated" }]} newHref="/admin/listings/new" detailHref="/admin/listings/{id}" />
    </Suspense>  );
}

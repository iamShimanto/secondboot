import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "History" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="History" endpoint="/admin/pricing/history" permission="pricing.read" columns={[{ key: "listing", label: "Offer" }, { key: "priceMinor", label: "Current price" }, { key: "status", label: "Status" }, { key: "updatedAt", label: "Updated" }]} detailHref="/admin/pricing/history/{id}" />
    </Suspense>  );
}

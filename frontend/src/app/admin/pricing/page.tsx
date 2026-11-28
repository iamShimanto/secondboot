import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Pricing" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Pricing" endpoint="/admin/prices" permission="pricing.read" columns={[{ key: "listing", label: "Listing" }, { key: "priceMinor", label: "Price" }, { key: "previousPriceMinor", label: "Previous" }, { key: "effectiveAt", label: "Effective" }, { key: "createdAt", label: "Date" }]} />
    </Suspense>  );
}

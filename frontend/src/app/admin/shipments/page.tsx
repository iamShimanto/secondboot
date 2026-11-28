import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Shipments" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Shipments" endpoint="/admin/shipments" permission="shipments.read" columns={[{ key: "id", label: "Shipment" }, { key: "order", label: "Order" }, { key: "provider", label: "Courier" }, { key: "trackingRef", label: "Tracking" }, { key: "status", label: "Status" }]} newHref="/admin/shipments/new" detailHref="/admin/shipments/{id}" />
    </Suspense>  );
}

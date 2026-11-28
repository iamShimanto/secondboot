import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Delivery exceptions" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Delivery exceptions" endpoint="/admin/shipments" permission="delivery-exceptions.read" columns={[{ key: "provider", label: "Courier" }, { key: "trackingRef", label: "Tracking" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Created" }, { key: "updatedAt", label: "Updated" }]} detailHref="/admin/shipments/{id}" />
    </Suspense>  );
}

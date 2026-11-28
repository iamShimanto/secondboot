import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Delivery exceptions" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Delivery exceptions" endpoint="/admin/delivery-exceptions" permission="delivery-exceptions.read" columns={[{ key: "id", label: "Exception" }, { key: "shipment", label: "Shipment" }, { key: "reason", label: "Reason" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/delivery-exceptions/{id}" />
    </Suspense>  );
}

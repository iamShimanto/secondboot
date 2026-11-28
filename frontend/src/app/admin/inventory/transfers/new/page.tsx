import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/transfers" permission="inventory.read" backHref="/admin/inventory/transfers" fields={[{ name: "sourceWarehouseId", label: "Source warehouse ID", required: true }, { name: "destinationWarehouseId", label: "Destination warehouse ID", required: true }, { name: "lines", label: "Lines (JSON)", type: "json", required: true, help: "[{\"unitId\": \"…\", \"quantity\": 1}] or [{\"batchId\": \"…\", \"quantity\": 5}]" }]} />
    </Suspense>  );
}

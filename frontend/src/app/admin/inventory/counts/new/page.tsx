import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/counts" permission="inventory.read" backHref="/admin/inventory/counts" fields={[{ name: "warehouseId", label: "Warehouse ID", required: true }, { name: "lines", label: "Lines (JSON)", type: "json", required: true, help: "[{\"unitId\": \"…\", \"countedQty\": 3}] or [{\"batchId\": \"…\", \"countedQty\": 10}] — exactly one of unitId/batchId per line." }]} />
    </Suspense>  );
}

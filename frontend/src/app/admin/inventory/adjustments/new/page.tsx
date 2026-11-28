import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/adjustments" permission="inventory.read" backHref="/admin/inventory/adjustments" fields={[{ name: "unitId", label: "Unit ID", help: "Exactly one of unitId or batchId." }, { name: "batchId", label: "Batch ID" }, { name: "warehouseId", label: "Warehouse ID", required: true }, { name: "quantityDelta", label: "Quantity change", type: "number", required: true, help: "Positive to add stock, negative to remove; never 0." }, { name: "reason", label: "Reason", type: "textarea", required: true }]} />
    </Suspense>  );
}

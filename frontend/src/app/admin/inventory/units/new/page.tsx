import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/units" permission="inventory.read" backHref="/admin/inventory/units" fields={[{ name: "variantId", label: "Variant ID", required: true }, { name: "internalCode", label: "Internal code", required: true }, { name: "conditionId", label: "Condition ID", required: true }, { name: "warehouseId", label: "Warehouse ID", required: true }, { name: "receivedCost", label: "Received cost (paisa)", type: "number", required: true }, { name: "binId", label: "Bin ID", nullable: true }, { name: "identifiers", label: "Identifiers (JSON)", type: "json", help: "[{\"type\": \"SERIAL\", \"value\": \"SN123\"}]" }]} />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Adjustments" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Adjustments" endpoint="/admin/inventory/adjustments" permission="inventory.read" columns={[{ key: "internalCode", label: "Unit / batch" }, { key: "sku", label: "SKU" }, { key: "condition", label: "Condition" }, { key: "warehouse", label: "Warehouse" }, { key: "status", label: "Status" }]} newHref="/admin/inventory/adjustments/new" detailHref="/admin/inventory/adjustments/{id}" />
    </Suspense>  );
}

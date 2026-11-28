import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Damaged" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Damaged" endpoint="/admin/inventory/damaged" permission="inventory.read" columns={[{ key: "internalCode", label: "Unit / batch" }, { key: "sku", label: "SKU" }, { key: "condition", label: "Condition" }, { key: "warehouse", label: "Warehouse" }, { key: "status", label: "Status" }]} detailHref="/admin/inventory/damaged/{id}" />
    </Suspense>  );
}

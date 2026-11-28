import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Adjustments" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Adjustments" endpoint="/admin/adjustments" permission="inventory.read" columns={[{ key: "quantityDelta", label: "Qty change" }, { key: "reason", label: "Reason" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Created" }]} newHref="/admin/inventory/adjustments/new" />
    </Suspense>  );
}

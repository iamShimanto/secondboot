import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Movements" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Movements" endpoint="/admin/parts/movements" permission="parts.read" columns={[{ key: "sku", label: "Part SKU" }, { key: "name", label: "Name" }, { key: "warehouse", label: "Warehouse" }, { key: "onHand", label: "On-hand" }, { key: "status", label: "Status" }]} detailHref="/admin/parts/movements/{id}" />
    </Suspense>  );
}

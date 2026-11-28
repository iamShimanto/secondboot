import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Stock" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Stock" endpoint="/admin/parts/stock" permission="parts.read" columns={[{ key: "sku", label: "Part SKU" }, { key: "name", label: "Name" }, { key: "warehouse", label: "Warehouse" }, { key: "onHand", label: "On-hand" }, { key: "status", label: "Status" }]} detailHref="/admin/parts/stock/{id}" />
    </Suspense>  );
}

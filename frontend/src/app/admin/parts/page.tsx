import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Parts" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Parts" endpoint="/admin/parts" permission="parts.read" columns={[{ key: "sku", label: "Part SKU" }, { key: "name", label: "Name" }, { key: "warehouse", label: "Warehouse" }, { key: "onHand", label: "On-hand" }, { key: "status", label: "Status" }]} newHref="/admin/parts/new" detailHref="/admin/parts/{id}" />
    </Suspense>  );
}

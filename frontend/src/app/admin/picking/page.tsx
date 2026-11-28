import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Picking" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Picking" endpoint="/admin/picking" permission="picking.read" columns={[{ key: "id", label: "Pick list" }, { key: "order", label: "Order" }, { key: "warehouse", label: "Warehouse" }, { key: "status", label: "Status" }]} detailHref="/admin/picking/{id}" />
    </Suspense>  );
}

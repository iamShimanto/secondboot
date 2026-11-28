import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Purchasing" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Purchasing" endpoint="/admin/purchase-orders" permission="reports.read" columns={[{ key: "number", label: "PO" }, { key: "supplier", label: "Supplier" }, { key: "status", label: "Status" }, { key: "totalMinor", label: "Total" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/purchases/{id}" />
    </Suspense>  );
}

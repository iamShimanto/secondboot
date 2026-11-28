import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Receipts" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Receipts" endpoint="/admin/receipts" permission="receipts.read" columns={[{ key: "number", label: "Receipt" }, { key: "purchaseOrder", label: "PO" }, { key: "warehouse", label: "Warehouse" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/receipts/{id}" />
    </Suspense>  );
}

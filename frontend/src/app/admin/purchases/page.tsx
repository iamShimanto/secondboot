import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Purchases" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Purchases" endpoint="/admin/purchase-orders" permission="purchases.read" columns={[{ key: "number", label: "PO number" }, { key: "supplier", label: "Supplier" }, { key: "status", label: "Status" }, { key: "totalMinor", label: "Total" }, { key: "createdAt", label: "Date" }]} newHref="/admin/purchases/new" detailHref="/admin/purchases/{id}" />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Purchases" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Purchases" endpoint={`/admin/purchase-orders?supplierId=${id}`} permission="suppliers.read" columns={[{ key: "number", label: "PO" }, { key: "supplier", label: "Supplier" }, { key: "status", label: "Status" }, { key: "totalMinor", label: "Total" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/purchases/{id}" />
    </Suspense>
  );
}

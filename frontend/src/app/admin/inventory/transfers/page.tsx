import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Transfers" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Transfers" endpoint="/admin/transfers" permission="inventory.read" columns={[{ key: "sourceWarehouseId", label: "From" }, { key: "destinationWarehouseId", label: "To" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Created" }]} newHref="/admin/inventory/transfers/new" />
    </Suspense>  );
}

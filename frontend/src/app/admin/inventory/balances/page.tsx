import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Balances" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Balances" endpoint="/admin/balances" permission="inventory.read" columns={[{ key: "warehouse", label: "Warehouse" }, { key: "onHand", label: "On hand" }, { key: "reserved", label: "Reserved" }, { key: "allocated", label: "Allocated" }, { key: "available", label: "Available" }, { key: "updatedAt", label: "Updated" }]} />
    </Suspense>  );
}

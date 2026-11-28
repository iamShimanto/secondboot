import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Stock" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Stock" endpoint={`/admin/warehouses/${id}/stock`} permission="warehouses.read" columns={[{ key: "onHand", label: "On hand" }, { key: "reserved", label: "Reserved" }, { key: "allocated", label: "Allocated" }, { key: "available", label: "Available" }, { key: "updatedAt", label: "Updated" }]} />
    </Suspense>
  );
}

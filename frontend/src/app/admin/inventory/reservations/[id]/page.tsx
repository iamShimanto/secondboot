import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Reservations" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Reservations" endpoint="/admin/reservations" permission="inventory.read" columns={[{ key: "orderId", label: "Order" }, { key: "quantity", label: "Qty" }, { key: "status", label: "Status" }, { key: "expiresAt", label: "Expires" }, { key: "createdAt", label: "Created" }]} />
    </Suspense>
  );
}

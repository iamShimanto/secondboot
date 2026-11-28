import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Cancellations" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Cancellations" endpoint="/admin/orders/cancellations" permission="orders.read" columns={[{ key: "reason", label: "Reason" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }, { key: "updatedAt", label: "Updated" }]} />
    </Suspense>
  );
}

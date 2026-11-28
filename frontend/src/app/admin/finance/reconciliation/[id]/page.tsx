import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Reconciliation" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Reconciliation" endpoint="/admin/payments" permission="finance.read" columns={[{ key: "orderNumber", label: "Order" }, { key: "method", label: "Method" }, { key: "status", label: "Status" }, { key: "amountMinor", label: "Amount" }, { key: "createdAt", label: "Date" }]} />
    </Suspense>
  );
}

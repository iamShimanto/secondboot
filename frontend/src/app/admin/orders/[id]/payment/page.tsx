import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Payment" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Payment" endpoint={`/admin/payments?orderId=${id}`} permission="orders.read" columns={[{ key: "orderNumber", label: "Order" }, { key: "method", label: "Method" }, { key: "status", label: "Status" }, { key: "amountMinor", label: "Amount" }, { key: "createdAt", label: "Date" }]} />
    </Suspense>
  );
}

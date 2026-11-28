import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Purchases" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Purchases"} endpoint={`/admin/purchase-orders/${id}`} permission={"purchases.read"} actions={[{ label: "Submit for approval", path: "/admin/purchase-orders/{id}/submit", method: "POST", confirm: "Submit this purchase order for approval?" }, { label: "Cancel purchase order", path: "/admin/purchase-orders/{id}/cancel", method: "POST", confirm: "Cancel this purchase order?", reason: true, danger: true }]} />
    </Suspense>
  );
}

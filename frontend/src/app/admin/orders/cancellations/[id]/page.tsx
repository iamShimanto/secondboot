import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Cancellations" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Cancellations"} endpoint={`/admin/orders/cancellations/${id}`} permission={"orders.read"} actions={[{ label: "Confirm order", path: "/admin/orders/cancellations/${id}/confirm", method: "POST", confirm: "Confirm this order and start fulfilment?" }, { label: "Cancel order", path: "/admin/orders/cancellations/${id}/cancel", method: "POST", confirm: "Cancel this order? Stock reservations are released.", reason: true, danger: true }]} />
    </Suspense>
  );
}

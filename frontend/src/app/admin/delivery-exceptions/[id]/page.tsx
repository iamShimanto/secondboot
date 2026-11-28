import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Delivery exception" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Delivery exception"} endpoint={`/admin/shipments/${id}`} permission={"fulfillment.read"} actions={[{ label: "Mark delivered", path: "/admin/shipments/{id}/delivered", method: "POST", confirm: "Mark this shipment delivered?" }, { label: "Report exception", path: "/admin/shipments/{id}/exception", method: "POST", confirm: "Report a delivery exception?", fields: [{ name: "reason", label: "Reason", type: "textarea", required: true }] }]} />
    </Suspense>  );
}

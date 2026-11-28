import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Shipments" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Shipments"} endpoint={`/admin/shipments/${id}`} permission={"shipments.read"} actions={[{ label: "Pick shipment", path: "/admin/shipments/{id}/pick", method: "POST", confirm: "Mark this shipment picked?" }, { label: "Pack shipment", path: "/admin/shipments/{id}/pack", method: "POST", confirm: "Mark this shipment packed?", fields: [{ name: "weightGrams", label: "Weight (grams)", type: "number" }, { name: "dimensions", label: "Dimensions" }] }, { label: "Dispatch shipment", path: "/admin/shipments/{id}/dispatch", method: "POST", confirm: "Dispatch this shipment? The courier is notified where configured." }, { label: "Mark delivered", path: "/admin/shipments/{id}/delivered", method: "POST", confirm: "Mark this shipment delivered?" }, { label: "Report exception", path: "/admin/shipments/{id}/exception", method: "POST", confirm: "Report a delivery exception?", fields: [{ name: "reason", label: "Reason", type: "textarea", required: true }] }]} />
    </Suspense>
  );
}

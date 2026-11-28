import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Packing" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Packing"} endpoint={`/admin/shipments/${id}`} permission={"fulfillment.read"} actions={[{ label: "Pack shipment", path: "/admin/shipments/{id}/pack", method: "POST", confirm: "Mark this shipment packed?", fields: [{ name: "weightGrams", label: "Weight (grams)", type: "number" }, { name: "dimensions", label: "Dimensions" }] }]} />
    </Suspense>  );
}

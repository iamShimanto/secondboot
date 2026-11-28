import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Picking" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Picking"} endpoint={`/admin/shipments/${id}`} permission={"fulfillment.read"} actions={[{ label: "Pick shipment", path: "/admin/shipments/{id}/pick", method: "POST", confirm: "Mark this shipment picked?" }]} />
    </Suspense>  );
}

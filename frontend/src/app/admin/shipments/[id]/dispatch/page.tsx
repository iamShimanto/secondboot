import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Dispatch" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Dispatch"} endpoint={`/admin/shipments/${id}/dispatch`} permission={"shipments.read"} actions={[{ label: "Dispatch shipment", path: "/admin/shipments/${id}/dispatch/dispatch", method: "POST", confirm: "Dispatch this shipment? The courier is notified where configured." }]} />
    </Suspense>
  );
}

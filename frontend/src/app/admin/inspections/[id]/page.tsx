import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Inspections" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Inspections"} endpoint={`/admin/inspections/${id}`} permission={"inspections.read"} actions={[{ label: "Start inspection", path: "/admin/inspections/{id}/start", method: "POST" }, { label: "Request re-inspection", path: "/admin/inspections/{id}/reinspect", method: "POST", confirm: "Send this inspection back for re-inspection?" }]} />
    </Suspense>
  );
}

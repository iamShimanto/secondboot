import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Repairs" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Repairs"} endpoint={`/admin/repairs/${id}`} permission={"repairs.read"} actions={[{ label: "Approve repair", path: "/admin/repairs/{id}/approve", method: "POST", confirm: "Approve this repair with the estimate below?", fields: [{ name: "estimateMinor", label: "Estimate (paisa)", type: "number", required: true }, { name: "reason", label: "Reason", type: "textarea" }] }, { label: "Start repair", path: "/admin/repairs/{id}/start", method: "POST", confirm: "Start work on this repair?" }, { label: "Complete repair", path: "/admin/repairs/{id}/complete", method: "POST", confirm: "Mark this repair complete?" }, { label: "Close repair", path: "/admin/repairs/{id}/close", method: "POST", confirm: "Close this repair?" }]} />
    </Suspense>
  );
}

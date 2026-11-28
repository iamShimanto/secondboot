import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Resolution" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Resolution"} endpoint={`/admin/warranty-claims/${id}`} permission={"warranty.read"} actions={[{ label: "Mark resolved", path: "/admin/warranty-claims/{id}/resolve", method: "POST", confirm: "Mark this claim resolved?", fields: [{ name: "resolution", label: "Resolution", type: "select", required: true, options: [{ value: "REFUND", label: "Refund" }, { value: "REPLACEMENT", label: "Replacement" }, { value: "REPAIR", label: "Repair" }] }, { name: "note", label: "Note", type: "textarea" }] }]} />
    </Suspense>
  );
}

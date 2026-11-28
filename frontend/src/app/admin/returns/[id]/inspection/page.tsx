import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Inspection" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Inspection"} endpoint={`/admin/returns/${id}`} permission={"returns.read"} actions={[{ label: "Record inspection", path: "/admin/returns/{id}/inspect", method: "POST", confirm: "Record the inspection outcome?", fields: [{ name: "outcome", label: "Outcome", type: "select", required: true, options: [{ value: "PASS", label: "Pass" }, { value: "FAIL", label: "Fail" }] }, { name: "inspectionId", label: "Inspection ID" }] }, { label: "Reject return", path: "/admin/returns/{id}/reject", method: "POST", confirm: "Reject this return?", fields: [{ name: "reason", label: "Reason", type: "textarea", required: true }] }, { label: "Close return", path: "/admin/returns/{id}/close", method: "POST", confirm: "Close this return?" }]} />
    </Suspense>
  );
}

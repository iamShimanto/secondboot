import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Review" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Review"} endpoint={`/admin/inspections/${id}/review`} recordKey="inspection" permission={"inspections.read"} actions={[{ label: "Approve inspection (QC)", path: "/admin/inspections/{id}/approve", method: "POST", confirm: "Approve this inspection and set the grade?", fields: [{ name: "grade", label: "Grade", type: "select", required: true, options: [{ value: "A", label: "A" }, { value: "B", label: "B" }, { value: "C", label: "C" }] }, { name: "reason", label: "Reason", type: "textarea" }] }]} />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Review" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Review"} endpoint={`/admin/inspections/${id}/review`} permission={"inspections.read"} actions={[{ label: "Approve inspection (QC)", path: "/admin/inspections/${id}/review/approve", method: "POST", confirm: "Approve this inspection and set the grade?", reason: true }]} />
    </Suspense>
  );
}

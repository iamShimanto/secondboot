import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Review" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Review"} endpoint={`/admin/returns/${id}`} permission={"returns.read"} actions={[{ label: "Start review", path: "/admin/returns/{id}/review", method: "POST", confirm: "Start reviewing this return? Approve is only possible after review starts." }, { label: "Approve return", path: "/admin/returns/{id}/approve", method: "POST", confirm: "Approve this return request?", reason: true }]} />
    </Suspense>
  );
}

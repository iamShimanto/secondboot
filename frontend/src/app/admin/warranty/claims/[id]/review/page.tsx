import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Review" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Review"} endpoint={`/admin/warranty-claims/${id}`} permission={"warranty.read"} actions={[{ label: "Start review", path: "/admin/warranty-claims/{id}/review", method: "POST", confirm: "Start reviewing this claim? Approve is only possible after review starts." }, { label: "Approve claim", path: "/admin/warranty-claims/{id}/approve", method: "POST", confirm: "Approve this warranty claim?", reason: true }]} />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Adjustments" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Adjustments"} endpoint={`/admin/adjustments/${id}`} permission={"inventory.read"} actions={[{ label: "Approve adjustment", path: "/admin/adjustments/{id}/approve", method: "POST", confirm: "Approve this adjustment? Stock moves immediately." }, { label: "Reject adjustment", path: "/admin/adjustments/{id}/reject", method: "POST", confirm: "Reject this adjustment?", reason: true }]} />
    </Suspense>
  );
}

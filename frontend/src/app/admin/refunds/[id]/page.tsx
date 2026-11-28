import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Refunds" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Refunds"} endpoint={`/admin/refunds/${id}`} permission={"refunds.read"} actions={[{ label: "Approve refund", path: "/admin/refunds/{id}/approve", method: "POST", confirm: "Approve this refund? The provider refund is started by the server.", reason: true }, { label: "Reject refund", path: "/admin/refunds/{id}/reject", method: "POST", confirm: "Reject this refund?", fields: [{ name: "reason", label: "Reason", type: "textarea", required: true }] }]} />
    </Suspense>
  );
}

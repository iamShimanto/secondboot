import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Approve" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Approve"} endpoint={`/admin/purchase-orders/${id}`} permission={"purchases.read"} actions={[{ label: "Approve purchase order", path: "/admin/purchase-orders/${id}/approve", method: "POST", confirm: "Approve this purchase order?", reason: true }]} />
    </Suspense>
  );
}

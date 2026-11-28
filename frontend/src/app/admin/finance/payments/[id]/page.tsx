import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Payments" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Payments"} endpoint={`/admin/payments/${id}`} permission={"finance.read"} actions={[{ label: "Reconcile payment", path: "/admin/payments/{id}/reconcile", method: "POST", confirm: "Mark this payment reconciled?", fields: [{ name: "reason", label: "Reason", type: "textarea" }] }]} />
    </Suspense>
  );
}

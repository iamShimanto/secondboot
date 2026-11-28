import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Supplier payments" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Supplier payments"} endpoint={`/admin/supplier-payments/${id}`} permission={"supplier-payments.read"} actions={[{ label: "Post payment", path: "/admin/supplier-payments/${id}/post", method: "POST", confirm: "Post this supplier payment to the ledger?", reason: true }]} />
    </Suspense>
  );
}

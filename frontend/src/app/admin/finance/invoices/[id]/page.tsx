import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Invoices" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Invoices"} endpoint={`/admin/invoices/${id}`} permission={"finance.read"} actions={[{ label: "Issue invoice", path: "/admin/invoices/{id}/issue", method: "POST", confirm: "Issue this invoice? An issued invoice is immutable." }]} />
    </Suspense>
  );
}

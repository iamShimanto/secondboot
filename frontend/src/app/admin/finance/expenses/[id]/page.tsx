import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Expense" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Expense"} endpoint={`/admin/expenses/${id}`} permission={"finance.read"} actions={[{ label: "Approve expense", path: "/admin/expenses/{id}/approve", method: "POST", confirm: "Approve this expense?" }, { label: "Reject expense", path: "/admin/expenses/{id}/reject", method: "POST", confirm: "Reject this expense?", reason: true, danger: true }]} />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Expenses" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Expenses" endpoint="/admin/expenses" permission="finance.read" columns={[{ key: "category", label: "Category" }, { key: "description", label: "Description" }, { key: "amountMinor", label: "Amount" }, { key: "approvalStatus", label: "Approval" }, { key: "incurredAt", label: "Incurred" }]} />
    </Suspense>
  );
}

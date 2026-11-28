import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Credit notes" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Credit notes" endpoint="/admin/credit-notes" permission="finance.read" columns={[{ key: "number", label: "Credit note" }, { key: "amountMinor", label: "Amount" }, { key: "reason", label: "Reason" }, { key: "createdAt", label: "Date" }]} />
    </Suspense>
  );
}

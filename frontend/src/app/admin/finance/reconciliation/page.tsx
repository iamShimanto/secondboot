import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Reconciliation" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Reconciliation" endpoint="/admin/finance/reconciliation" permission="finance.read" columns={[{ key: "reference", label: "Reference" }, { key: "amountMinor", label: "Amount" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/finance/reconciliation/{id}" />
    </Suspense>  );
}

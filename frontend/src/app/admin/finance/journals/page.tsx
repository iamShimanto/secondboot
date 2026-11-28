import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Journals" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Journals" endpoint="/admin/finance/journals" permission="finance.read" columns={[{ key: "reference", label: "Reference" }, { key: "amountMinor", label: "Amount" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/finance/journals/{id}" />
    </Suspense>  );
}

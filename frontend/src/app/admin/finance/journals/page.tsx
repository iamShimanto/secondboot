import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Journals" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Journals" endpoint="/admin/ledger/journals" permission="finance.read" newHref="/admin/finance/journals/new" columns={[{ key: "sourceType", label: "Source" }, { key: "status", label: "Status" }, { key: "memo", label: "Memo" }, { key: "createdAt", label: "Date" }]} />
    </Suspense>  );
}

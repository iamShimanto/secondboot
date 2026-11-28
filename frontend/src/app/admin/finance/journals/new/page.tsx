import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New journal" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New journal"} endpoint="/admin/ledger/journals" permission={"finance.create"} backHref={"/admin/finance/journals"} fields={[{ name: "sourceType", label: "Source type", required: true, help: "E.g. ORDER, REFUND, EXPENSE." }, { name: "sourceId", label: "Source ID (UUID)", required: true }, { name: "memo", label: "Memo", type: "textarea" }, { name: "lines", label: "Lines (JSON)", type: "json", required: true, help: "[{\"accountId\": \"…\", \"debitMinor\": 100000, \"creditMinor\": 0}] — at least two lines." }]} />
    </Suspense>  );
}

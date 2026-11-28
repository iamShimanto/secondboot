import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New ledger account" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New ledger account"} endpoint="/admin/ledger/accounts" permission={"finance.create"} backHref={"/admin/finance/accounts"} fields={[{ name: "code", label: "Code", required: true }, { name: "name", label: "Account name", required: true }, { name: "type", label: "Type", type: "select", required: true, options: [{ value: "ASSET", label: "Asset" }, { value: "LIABILITY", label: "Liability" }, { value: "EQUITY", label: "Equity" }, { value: "REVENUE", label: "Revenue" }, { value: "EXPENSE", label: "Expense" }] }]} />
    </Suspense>  );
}

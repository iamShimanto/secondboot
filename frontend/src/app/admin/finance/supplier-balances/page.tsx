import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Supplier balances" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Supplier balances" endpoint="/admin/finance/supplier-balances" permission="finance.read" columns={[{ key: "reference", label: "Reference" }, { key: "amountMinor", label: "Amount" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/finance/supplier-balances/{id}" />
    </Suspense>  );
}

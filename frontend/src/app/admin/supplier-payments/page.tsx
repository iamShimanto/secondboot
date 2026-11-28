import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Supplier payments" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Supplier payments" endpoint="/admin/supplier-payments" permission="supplier-payments.read" columns={[{ key: "reference", label: "Reference" }, { key: "supplier", label: "Supplier" }, { key: "amountMinor", label: "Amount" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} newHref="/admin/supplier-payments/new" detailHref="/admin/supplier-payments/{id}" />
    </Suspense>  );
}

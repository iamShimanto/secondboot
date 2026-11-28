import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/supplier-payments" permission="supplier-payments.read" backHref="/admin/supplier-payments" fields={[{ name: "supplierId", label: "Supplier ID", required: true }, { name: "amountMinor", label: "Amount (paisa)", type: "number", required: true }, { name: "method", label: "Method", help: "E.g. BANK_TRANSFER, CASH, BKASH." }, { name: "reference", label: "Reference" }, { name: "poId", label: "Purchase order ID" }]} />
    </Suspense>  );
}

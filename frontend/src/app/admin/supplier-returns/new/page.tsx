import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/supplier-returns" permission="supplier-returns.read" backHref="/admin/supplier-returns" fields={[{ name: "supplierId", label: "Supplier ID", required: true }, { name: "lines", label: "Lines (JSON)", type: "json", required: true, help: "[{\"unitId\": \"…\", \"quantity\": 1, \"amountMinor\": 50000}] or batchId per line." }, { name: "reason", label: "Reason", type: "textarea" }, { name: "receiptId", label: "Receipt ID" }]} />
    </Suspense>  );
}

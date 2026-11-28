import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New credit note" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New credit note"} endpoint="/admin/credit-notes" permission={"finance.create"} backHref={"/admin/finance/credit-notes"} fields={[{ name: "invoiceId", label: "Invoice ID", required: true }, { name: "amountMinor", label: "Amount (paisa)", type: "number", required: true }, { name: "reason", label: "Reason", type: "textarea", required: true }]} />
    </Suspense>  );
}

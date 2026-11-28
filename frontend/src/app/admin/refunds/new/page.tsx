import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New refund" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New refund"} endpoint="/admin/refunds" permission={"payments.refund"} backHref={"/admin/refunds"} fields={[{ name: "paymentId", label: "Payment ID", required: true }, { name: "items", label: "Items (JSON)", type: "json", required: true, help: "[{\"orderItemId\": \"…\", \"qty\": 1, \"amountMinor\": 50000}]" }, { name: "reason", label: "Reason", type: "textarea", required: true }]} />
    </Suspense>  );
}

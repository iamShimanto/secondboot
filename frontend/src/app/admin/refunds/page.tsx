import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Refunds" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Refunds" endpoint="/admin/refunds" permission="refunds.read" newHref="/admin/refunds/new" columns={[{ key: "id", label: "Refund" }, { key: "payment", label: "Payment" }, { key: "amountMinor", label: "Amount" }, { key: "status", label: "Status" }]} detailHref="/admin/refunds/{id}" />
    </Suspense>  );
}

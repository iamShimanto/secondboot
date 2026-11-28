import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Collections" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Collections" endpoint="/admin/cod-collections" permission="cod.read" detailHref="/admin/cod/collections/{id}" columns={[{ key: "orderId", label: "Order" }, { key: "amountMinor", label: "Amount" }, { key: "status", label: "Status" }, { key: "collectedAt", label: "Collected" }]} />
    </Suspense>  );
}

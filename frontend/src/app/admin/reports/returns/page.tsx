import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Returns" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Returns" endpoint="/admin/returns" permission="reports.read" columns={[{ key: "orderId", label: "Order" }, { key: "status", label: "Status" }, { key: "reason", label: "Reason" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/returns/{id}" />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Profit" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Profit" endpoint="/admin/orders" permission="reports.read" columns={[{ key: "number", label: "Order" }, { key: "status", label: "Status" }, { key: "paymentStatus", label: "Payment" }, { key: "totalMinor", label: "Total" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/orders/{id}" />
    </Suspense>  );
}

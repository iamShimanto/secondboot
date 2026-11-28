import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Cancellations" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Cancellations" endpoint="/admin/orders/cancellations" permission="orders.read" columns={[{ key: "number", label: "Order" }, { key: "customer", label: "Customer" }, { key: "totalMinor", label: "Total" }, { key: "status", label: "Status" }, { key: "paymentStatus", label: "Payment" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/orders/cancellations/{id}" />
    </Suspense>  );
}

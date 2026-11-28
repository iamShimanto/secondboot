import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Queue" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Queue" endpoint="/admin/orders/queue" permission="orders.read" columns={[{ key: "number", label: "Order" }, { key: "customer", label: "Customer" }, { key: "totalMinor", label: "Total" }, { key: "status", label: "Status" }, { key: "paymentStatus", label: "Payment" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/orders/queue/{id}" />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountPage } from "@/components/templates";

export const metadata: Metadata = { title: "Orders" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AccountPage title="Orders" endpoint="/account/orders" columns={[{ key: "number", label: "Order" }, { key: "status", label: "Status" }, { key: "paymentStatus", label: "Payment" }, { key: "totalMinor", label: "Total" }, { key: "createdAt", label: "Date" }]} detailHref="/account/orders/{id}" />
    </Suspense>  );
}

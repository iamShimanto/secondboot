import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/shipments" permission="shipments.read" backHref="/admin/shipments" fields={[{ name: "orderId", label: "Order ID", required: true }, { name: "warehouseId", label: "Warehouse ID", required: true }, { name: "items", label: "Items (JSON)", type: "json", required: true, help: "[{\"orderItemId\": \"…\", \"quantity\": 1}]" }, { name: "provider", label: "Courier provider" }, { name: "shippingOptionId", label: "Shipping option ID" }]} />
    </Suspense>  );
}

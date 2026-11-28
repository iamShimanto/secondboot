import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountRequestForm } from "@/components/account-sections";

export const metadata: Metadata = { title: "New return request" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AccountRequestForm title="New return request" endpoint="/account/returns" fields={[{ name: "orderId", label: "Order ID", required: true, help: "The order this item belongs to." }, { name: "orderItemId", label: "Order item ID", required: true }, { name: "quantity", label: "Quantity", type: "number", required: true }, { name: "reason", label: "Reason", type: "textarea", required: true }, { name: "requestedResolution", label: "Requested resolution", type: "select", required: true, options: [{ value: "refund", label: "Refund" }, { value: "replacement", label: "Replacement" }, { value: "repair", label: "Repair" }] }]} successHref="/account/returns" />
    </Suspense>  );
}

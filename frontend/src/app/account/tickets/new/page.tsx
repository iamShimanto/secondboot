import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountRequestForm } from "@/components/account-sections";

export const metadata: Metadata = { title: "New support ticket" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AccountRequestForm title="New support ticket" endpoint="/account/tickets" fields={[{ name: "subject", label: "Subject", required: true }, { name: "category", label: "Category", type: "select", options: [{ value: "order", label: "Order" }, { value: "payment", label: "Payment" }, { value: "return", label: "Return / warranty" }, { value: "product", label: "Product" }, { value: "other", label: "Other" }] }, { name: "orderId", label: "Related order ID", help: "Optional." }, { name: "message", label: "Message", type: "textarea", required: true }]} successHref="/account/tickets" />
    </Suspense>  );
}

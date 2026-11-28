import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountRequestForm } from "@/components/account-sections";

export const metadata: Metadata = { title: "Cancel order" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AccountRequestForm title="Cancel order" intro="Cancelling releases stock reservations. Refunds for paid orders follow the verified payment record." endpoint="/account/orders/cancel" fields={[{ name: "orderId", label: "Order ID", required: true, help: "The order UUID, or its public SB- number." }, { name: "reason", label: "Reason", type: "textarea", required: true }]} successHref="/account/orders" initialValues={{ orderId: id }} />
    </Suspense>  );
}

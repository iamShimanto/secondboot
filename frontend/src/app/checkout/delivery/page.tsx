"use client";

import { CheckoutShell, DeliveryForm, useCheckoutData } from "@/components/checkout-flow";
import { LoadingSkeleton } from "@/components/ui";

export default function CheckoutDeliveryPage() {
  const { data, save, loaded } = useCheckoutData();
  if (!loaded) return <div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>;
  return (
    <CheckoutShell step="delivery" title="Delivery options">
      <DeliveryForm data={data} save={save} nextHref="/checkout/payment" />
    </CheckoutShell>
  );
}

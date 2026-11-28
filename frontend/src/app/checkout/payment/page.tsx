"use client";

import { CheckoutShell, PaymentForm, useCheckoutData } from "@/components/checkout-flow";
import { LoadingSkeleton } from "@/components/ui";

export default function CheckoutPaymentPage() {
  const { data, save, loaded } = useCheckoutData();
  if (!loaded) return <div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>;
  return (
    <CheckoutShell step="payment" title="Payment method">
      <PaymentForm data={data} save={save} nextHref="/checkout/review" />
    </CheckoutShell>
  );
}

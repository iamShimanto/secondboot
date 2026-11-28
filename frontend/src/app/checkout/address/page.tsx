"use client";

import { AddressForm, CheckoutShell, useCheckoutData } from "@/components/checkout-flow";
import { LoadingSkeleton } from "@/components/ui";

export default function CheckoutAddressPage() {
  const { data, save, loaded } = useCheckoutData();
  if (!loaded) return <div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>;
  return (
    <CheckoutShell step="address" title="Delivery address">
      <AddressForm data={data} save={save} nextHref="/checkout/delivery" />
    </CheckoutShell>
  );
}

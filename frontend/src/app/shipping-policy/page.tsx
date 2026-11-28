import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { ContentPage } from "@/components/templates";

export const metadata: Metadata = { title: "Shipping policy" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <ContentPage slug="shipping-policy" fallbackTitle="Shipping policy" fallbackBody="Orders are dispatched from our warehouse in Bangladesh. Delivery times depend on the shipping zone for your address and are shown at checkout. COD is available across Bangladesh. Shipping fees are calculated by the server quote at checkout." />
    </Suspense>  );
}

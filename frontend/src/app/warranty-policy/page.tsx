import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { ContentPage } from "@/components/templates";

export const metadata: Metadata = { title: "Warranty policy" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <ContentPage slug="warranty-policy" fallbackTitle="Warranty policy" fallbackBody="Warranty duration and coverage are stated on each listing and recorded in the warranty entitlement for your order item. Warranty claims are reviewed item by item; prior claims, deadlines and evidence are checked before approval." />
    </Suspense>  );
}

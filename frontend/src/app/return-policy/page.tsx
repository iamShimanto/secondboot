import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { ContentPage } from "@/components/templates";

export const metadata: Metadata = { title: "Return policy" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <ContentPage slug="return-policy" fallbackTitle="Return policy" fallbackBody="Returns are accepted within the period stated on each listing and the return policy version in force at purchase. Returned devices are inspected before any refund, replacement or repair is issued. Parts-only devices carry the restrictions disclosed on their listing." />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { ContentPage } from "@/components/templates";

export const metadata: Metadata = { title: "Condition guide" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <ContentPage slug="condition-guide" fallbackTitle="Condition guide" fallbackBody="New: unused, sealed. Open-box: unused, box opened. Like-new: minimal signs of use. Refurbished: professionally restored and tested. Used A/B/C: graded by cosmetic and functional condition. Parts-only: sold for parts or repair, with functionality limits disclosed on the listing." />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { ContentPage } from "@/components/templates";

export const metadata: Metadata = { title: "About SecondBoot" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <ContentPage slug="about" fallbackTitle="About SecondBoot" fallbackBody="SecondBoot is a Bangladesh-first electronics store for new, open-box, pre-owned and refurbished devices. Every used device is inspected and graded before it is listed, with defects disclosed and warranty terms stated on the listing." />
    </Suspense>  );
}

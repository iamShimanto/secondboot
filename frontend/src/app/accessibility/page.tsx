import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { ContentPage } from "@/components/templates";

export const metadata: Metadata = { title: "Accessibility" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <ContentPage slug="accessibility" fallbackTitle="Accessibility" fallbackBody="SecondBoot aims to meet WCAG AA: keyboard navigation, visible focus, labelled controls, reduced-motion support and text alternatives for images. If you find an accessibility barrier, contact us and we will fix it." />
    </Suspense>  );
}

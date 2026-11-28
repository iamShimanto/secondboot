import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { ContentPage } from "@/components/templates";

export const metadata: Metadata = { title: "Inspection guide" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <ContentPage slug="inspection-guide" fallbackTitle="Inspection guide" fallbackBody="Every serialized device is inspected against a versioned checklist for its category: power-on, display, battery health where applicable, ports, buttons, cameras, storage health and cosmetic grading. Defects found are disclosed on the listing; failed units are quarantined and never sold." />
    </Suspense>  );
}

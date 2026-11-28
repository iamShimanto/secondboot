import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { ContentPage } from "@/components/templates";

export const metadata: Metadata = { title: "Privacy policy" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <ContentPage slug="privacy-policy" fallbackTitle="Privacy policy" fallbackBody="We collect only the personal data needed to fulfil orders, provide after-sales service and meet legal retention duties. Financial records are retained for the legally required period. You may request an export or deletion of your data from your account privacy page." />
    </Suspense>  );
}

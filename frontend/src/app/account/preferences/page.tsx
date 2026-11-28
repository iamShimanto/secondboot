import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { PreferencesSection } from "@/components/account-sections";

export const metadata: Metadata = { title: "Preferences" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <PreferencesSection />
    </Suspense>  );
}

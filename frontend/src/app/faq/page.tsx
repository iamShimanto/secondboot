import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { PublicList } from "@/components/templates";

export const metadata: Metadata = { title: "FAQ" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <PublicList title="Frequently asked questions" endpoint="/content/faqs" emptyTitle="No FAQs published yet" emptyBody="Answers to common questions will appear here." renderKind="faq" />
    </Suspense>  );
}

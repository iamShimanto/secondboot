import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { PublicList } from "@/components/templates";

export const metadata: Metadata = { title: "Help centre" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <PublicList title="Help centre" endpoint="/content/faqs" emptyTitle="No help articles published yet" emptyBody="Help articles will appear here once published." renderKind="tile" itemHref="/help/{slug}" />
    </Suspense>  );
}

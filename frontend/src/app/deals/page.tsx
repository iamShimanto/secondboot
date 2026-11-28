import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { PublicList } from "@/components/templates";

export const metadata: Metadata = { title: "Deals" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <PublicList title="Deals" endpoint="/catalog/deals" emptyTitle="Nothing here yet" emptyBody="Items in this section will appear here once published." renderKind="tile" itemHref="/deals/{slug}" />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { PublicList } from "@/components/templates";

export const metadata: Metadata = { title: "Guides" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <PublicList title="Guides" endpoint="/content/blogs?category=guides" emptyTitle="No articles published yet" emptyBody="Guides and articles will appear here once published." renderKind="article" itemHref="/guides/{slug}" />
    </Suspense>  );
}

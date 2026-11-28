import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { PublicDetail } from "@/components/templates";

export const metadata: Metadata = { title: "Deals" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <PublicDetail title={"Deals"} endpoint={`/catalog/deals/${slug}`} detailKind="collection" />
    </Suspense>
  );
}

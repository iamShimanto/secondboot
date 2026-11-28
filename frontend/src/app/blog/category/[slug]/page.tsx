import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { PublicList } from "@/components/templates";

export const metadata: Metadata = { title: "Blog category" };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <PublicList title={`Blog: ${slug}`} endpoint={`/content/blogs?category=${slug}`} emptyTitle="No articles in this category yet" emptyBody="Articles in this category will appear here once published." renderKind="article" itemHref="/blog/{slug}" />
    </Suspense>
  );
}

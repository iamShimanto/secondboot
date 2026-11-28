import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Blog post" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Blog post"} endpoint={`/admin/blogs/${id}`} permission={"content.read"} actions={[{ label: "Publish post", path: "/admin/blogs/{id}/publish", method: "POST", confirm: "Publish this blog post?" }]} editHref={`/admin/cms/blog/${id}/edit`} />
    </Suspense>  );
}

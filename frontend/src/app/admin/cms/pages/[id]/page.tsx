import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Page" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Page"} endpoint={`/admin/pages/${id}`} permission={"content.read"} actions={[{ label: "Publish page", path: "/admin/pages/{id}/publish", method: "POST", confirm: "Publish this page?" }]} editHref={`/admin/cms/pages/${id}/edit`} />
    </Suspense>  );
}

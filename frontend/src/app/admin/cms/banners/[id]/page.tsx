import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Banner" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Banner"} endpoint={`/admin/banners/${id}`} permission={"content.read"} actions={[{ label: "Publish banner", path: "/admin/banners/{id}/publish", method: "POST", confirm: "Publish this banner?" }, { label: "Unpublish banner", path: "/admin/banners/{id}/unpublish", method: "POST", confirm: "Unpublish this banner?", reason: true }]} editHref={`/admin/cms/banners/${id}/edit`} />
    </Suspense>  );
}

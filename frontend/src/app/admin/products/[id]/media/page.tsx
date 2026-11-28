import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Media" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Media"} endpoint={`/admin/products/${id}/media`} permission={"products.read"} actions={[{ label: "Archive", path: "/admin/products/${id}/media/archive", method: "POST", confirm: "Archive this product? Published listings must be unpublished first.", reason: true, danger: true }]} />
    </Suspense>
  );
}

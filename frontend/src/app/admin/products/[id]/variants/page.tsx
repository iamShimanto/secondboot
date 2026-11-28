import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Variants" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Variants"} endpoint={`/admin/products/${id}/variants`} permission={"products.read"} actions={[{ label: "Archive", path: "/admin/products/${id}/variants/archive", method: "POST", confirm: "Archive this product? Published listings must be unpublished first.", reason: true, danger: true }]} />
    </Suspense>
  );
}

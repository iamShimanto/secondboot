import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "COD collection" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"COD collection"} endpoint={`/admin/cod-collections/${id}`} permission={"fulfillment.cod"} actions={[{ label: "Collect COD", path: "/admin/cod-collections/{id}/collect", method: "POST", confirm: "Mark this COD amount collected?" }]} />
    </Suspense>  );
}

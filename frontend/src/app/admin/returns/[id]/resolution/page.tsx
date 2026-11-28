import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Resolution" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Resolution"} endpoint={`/admin/returns/${id}/resolution`} permission={"returns.read"} actions={[{ label: "Mark resolved", path: "/admin/returns/${id}/resolution/resolve", method: "POST", confirm: "Mark this return resolved?", reason: true }]} />
    </Suspense>
  );
}

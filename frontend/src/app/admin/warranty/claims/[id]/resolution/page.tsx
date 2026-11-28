import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Resolution" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Resolution"} endpoint={`/admin/warranty/claims/${id}/resolution`} permission={"warranty.read"} actions={[{ label: "Mark resolved", path: "/admin/warranty/claims/${id}/resolution/resolve", method: "POST", confirm: "Mark this claim resolved?", reason: true }]} />
    </Suspense>
  );
}

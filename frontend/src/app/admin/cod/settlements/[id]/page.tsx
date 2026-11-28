import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Settlements" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Settlements"} endpoint={`/admin/cod/settlements/${id}`} permission={"cod.read"} actions={[{ label: "Reconcile settlement", path: "/admin/cod/settlements/${id}/reconcile", method: "POST", confirm: "Reconcile this COD settlement?", reason: true }]} />
    </Suspense>
  );
}

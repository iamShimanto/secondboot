import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Transfers" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Transfers"} endpoint={`/admin/transfers/${id}`} permission={"inventory.read"} actions={[{ label: "Dispatch transfer", path: "/admin/transfers/{id}/dispatch", method: "POST", confirm: "Dispatch this transfer from the source warehouse?" }, { label: "Receive transfer", path: "/admin/transfers/{id}/receive", method: "POST", confirm: "Receive this transfer at the destination warehouse?" }]} />
    </Suspense>
  );
}

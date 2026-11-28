import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Intake" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Intake"} endpoint={`/admin/returns/${id}`} permission={"returns.read"} actions={[{ label: "Record pickup", path: "/admin/returns/{id}/pickup", method: "POST", confirm: "Record that the return was picked up?" }, { label: "Record receipt", path: "/admin/returns/{id}/receive", method: "POST", confirm: "Record that the returned item was received?" }]} />
    </Suspense>
  );
}

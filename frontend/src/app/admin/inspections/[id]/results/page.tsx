import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Results" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Results"} endpoint={`/admin/inspections/${id}/results`} permission={"inspections.read"} actions={[{ label: "Submit results", path: "/admin/inspections/${id}/results/results", method: "POST", confirm: "Submit inspection results?" }]} />
    </Suspense>
  );
}

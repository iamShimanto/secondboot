import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Results" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Results" endpoint={`/admin/inspections/${id}/results`} permission="inspections.read" columns={[{ key: "outcome", label: "Outcome" }, { key: "value", label: "Value" }, { key: "notes", label: "Notes" }, { key: "createdAt", label: "Date" }]} />
    </Suspense>
  );
}

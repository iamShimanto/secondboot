import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Diagnosis" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Diagnosis"} endpoint={`/admin/repairs/${id}/diagnose`} permission={"quality.repair"} backHref={"/admin/repairs"} redirectTo={`/admin/repairs/${id}`} fields={[{ name: "diagnosis", label: "Diagnosis", type: "textarea", required: true }, { name: "assignedToId", label: "Assigned to (staff ID)" }]} />
    </Suspense>  );
}

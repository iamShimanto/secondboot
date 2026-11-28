import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Service job" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Service job"} endpoint={`/admin/service-jobs/${id}`} permission={"aftersales.read"} actions={[{ label: "Diagnose job", path: "/admin/service-jobs/{id}/diagnose", method: "POST", confirm: "Save this diagnosis?", fields: [{ name: "diagnosis", label: "Diagnosis", type: "textarea", required: true }, { name: "assignedToId", label: "Assigned to (staff ID)" }] }, { label: "Complete job", path: "/admin/service-jobs/{id}/complete", method: "POST", confirm: "Mark this service job complete?", fields: [{ name: "resolution", label: "Resolution" }] }]} />
    </Suspense>  );
}

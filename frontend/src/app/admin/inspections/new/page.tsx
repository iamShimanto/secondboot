import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/inspections" permission="inspections.read" backHref="/admin/inspections" fields={[{ name: "unitId", label: "Unit ID", help: "Exactly one of unitId or batchId." }, { name: "batchId", label: "Batch ID" }, { name: "templateId", label: "Template ID", required: true }, { name: "technicianId", label: "Technician ID", nullable: true }]} />
    </Suspense>  );
}

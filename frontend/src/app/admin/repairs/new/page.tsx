import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/repairs" permission="repairs.read" backHref="/admin/repairs" fields={[{ name: "unitId", label: "Unit ID", required: true }, { name: "diagnosis", label: "Diagnosis", type: "textarea" }, { name: "assignedToId", label: "Assigned to (staff ID)", nullable: true }]} />
    </Suspense>  );
}

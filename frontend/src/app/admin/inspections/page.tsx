import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Inspections" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Inspections" endpoint="/admin/inspections" permission="inspections.read" columns={[{ key: "id", label: "Inspection" }, { key: "target", label: "Target" }, { key: "technician", label: "Technician" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} newHref="/admin/inspections/new" detailHref="/admin/inspections/{id}" />
    </Suspense>  );
}

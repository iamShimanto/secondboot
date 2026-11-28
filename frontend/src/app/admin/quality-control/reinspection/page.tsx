import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Reinspection" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Reinspection" endpoint="/admin/inspections?status=REINSPECTION_REQUIRED" permission="quality-control.read" columns={[{ key: "template", label: "Template" }, { key: "grade", label: "Grade" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Created" }]} detailHref="/admin/inspections/{id}" />
    </Suspense>  );
}

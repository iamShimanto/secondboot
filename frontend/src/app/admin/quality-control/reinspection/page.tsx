import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Reinspection" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Reinspection" endpoint="/admin/quality-control/reinspection" permission="quality-control.read" columns={[{ key: "target", label: "Target" }, { key: "inspection", label: "Inspection" }, { key: "grade", label: "Grade" }, { key: "status", label: "Status" }]} detailHref="/admin/quality-control/reinspection/{id}" />
    </Suspense>  );
}

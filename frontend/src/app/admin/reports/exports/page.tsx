import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Exports" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Exports" endpoint="/admin/reports/exports" permission="reports.read" columns={[{ key: "name", label: "Report" }, { key: "period", label: "Period" }, { key: "status", label: "Status" }]} detailHref="/admin/reports/exports/{id}" />
    </Suspense>  );
}

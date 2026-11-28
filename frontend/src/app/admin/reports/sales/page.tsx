import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Sales" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Sales" endpoint="/admin/reports/sales" permission="reports.read" columns={[{ key: "name", label: "Report" }, { key: "period", label: "Period" }, { key: "status", label: "Status" }]} detailHref="/admin/reports/sales/{id}" />
    </Suspense>  );
}

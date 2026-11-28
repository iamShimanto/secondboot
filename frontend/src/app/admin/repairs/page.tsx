import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Repairs" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Repairs" endpoint="/admin/repairs" permission="repairs.read" columns={[{ key: "id", label: "Job" }, { key: "unit", label: "Unit" }, { key: "technician", label: "Technician" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} newHref="/admin/repairs/new" detailHref="/admin/repairs/{id}" />
    </Suspense>  );
}

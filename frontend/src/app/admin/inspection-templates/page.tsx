import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Inspection templates" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Inspection templates" endpoint="/admin/inspection-templates" permission="inspection-templates.read" columns={[{ key: "name", label: "Template" }, { key: "category", label: "Category" }, { key: "version", label: "Version" }, { key: "status", label: "Status" }]} newHref="/admin/inspection-templates/new" detailHref="/admin/inspection-templates/{id}" />
    </Suspense>  );
}

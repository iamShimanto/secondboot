import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Grading rules" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Grading rules" endpoint="/admin/inspection-templates" permission="grading-rules.read" columns={[{ key: "name", label: "Template" }, { key: "version", label: "Version" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Created" }]} detailHref="/admin/inspection-templates/{id}" />
    </Suspense>  );
}

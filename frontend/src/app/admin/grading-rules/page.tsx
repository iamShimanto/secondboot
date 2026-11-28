import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Grading rules" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Grading rules" endpoint="/admin/grading-rules" permission="grading-rules.read" columns={[{ key: "category", label: "Category" }, { key: "grade", label: "Grade" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Effective" }]} detailHref="/admin/grading-rules/{id}" />
    </Suspense>  );
}

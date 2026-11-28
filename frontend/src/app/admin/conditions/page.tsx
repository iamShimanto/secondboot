import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Conditions" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Conditions" endpoint="/admin/conditions" permission="conditions.read" columns={[{ key: "code", label: "Code" }, { key: "label", label: "Label" }, { key: "grade", label: "Grade" }, { key: "active", label: "Active" }]} detailHref="/admin/conditions/{id}" />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Audit" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Audit" endpoint="/admin/audit" permission="audit.read" columns={[{ key: "action", label: "Action" }, { key: "actor", label: "Actor" }, { key: "entity", label: "Entity" }, { key: "createdAt", label: "Time" }]} detailHref="/admin/audit/{id}" />
    </Suspense>  );
}

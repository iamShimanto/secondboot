import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Compatibility" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Compatibility" endpoint="/admin/compatibility" permission="compatibility.read" columns={[{ key: "source", label: "Source" }, { key: "target", label: "Target" }, { key: "relation", label: "Relation" }, { key: "status", label: "Status" }]} detailHref="/admin/compatibility/{id}" />
    </Suspense>  );
}

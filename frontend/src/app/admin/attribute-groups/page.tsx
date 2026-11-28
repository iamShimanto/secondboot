import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Attribute groups" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Attribute groups" endpoint="/admin/attribute-groups" permission="attribute-groups.read" columns={[{ key: "name", label: "Name" }, { key: "sortOrder", label: "Order" }, { key: "createdAt", label: "Created" }]} detailHref="/admin/attribute-groups/{id}" />
    </Suspense>  );
}

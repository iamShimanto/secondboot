import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Attributes" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Attributes" endpoint="/admin/attributes" permission="attributes.read" columns={[{ key: "key", label: "Key" }, { key: "label", label: "Label" }, { key: "type", label: "Type" }, { key: "group", label: "Group" }, { key: "sortOrder", label: "Order" }]} newHref="/admin/attributes/new" detailHref="/admin/attributes/{id}" />
    </Suspense>  );
}

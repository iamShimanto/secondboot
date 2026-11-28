import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Footer" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Footer" endpoint="/admin/pages" permission="cms.read" columns={[{ key: "slug", label: "Slug" }, { key: "title", label: "Title" }, { key: "status", label: "Status" }, { key: "updatedAt", label: "Updated" }]} detailHref="/admin/cms/pages/{id}" />
    </Suspense>  );
}

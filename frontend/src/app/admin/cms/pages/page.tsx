import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Pages" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Pages" endpoint="/admin/pages" permission="cms.read" columns={[{ key: "slug", label: "Slug" }, { key: "title", label: "Title" }, { key: "status", label: "Status" }, { key: "updatedAt", label: "Updated" }]} newHref="/admin/cms/pages/new" detailHref="/admin/cms/pages/{id}" />
    </Suspense>  );
}

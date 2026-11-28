import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Banners" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Banners" endpoint="/admin/cms/banners" permission="cms.read" columns={[{ key: "title", label: "Title" }, { key: "type", label: "Type" }, { key: "status", label: "Status" }, { key: "updatedAt", label: "Updated" }]} newHref="/admin/cms/banners/new" detailHref="/admin/cms/banners/{id}" />
    </Suspense>  );
}

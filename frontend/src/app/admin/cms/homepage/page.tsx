import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Homepage" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Homepage" endpoint="/admin/banners" permission="cms.read" columns={[{ key: "title", label: "Title" }, { key: "position", label: "Position" }, { key: "status", label: "Status" }, { key: "updatedAt", label: "Updated" }]} detailHref="/admin/cms/banners/{id}" />
    </Suspense>  );
}

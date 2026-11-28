import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Marketing" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Marketing" endpoint="/admin/marketing" permission="marketing.read" columns={[{ key: "title", label: "Title" }, { key: "type", label: "Type" }, { key: "status", label: "Status" }]} detailHref="/admin/marketing/{id}" />
    </Suspense>  );
}

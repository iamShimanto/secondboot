import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Marketing" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Marketing" endpoint="/admin/promotions" permission="marketing.read" columns={[{ key: "title", label: "Promotion" }, { key: "code", label: "Code" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Created" }]} detailHref="/admin/promotions/{id}" />
    </Suspense>  );
}

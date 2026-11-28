import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Seo" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Seo" endpoint="/admin/seo" permission="marketing.read" newHref="/admin/marketing/seo/new" columns={[{ key: "path", label: "Path" }, { key: "title", label: "Title" }, { key: "description", label: "Description" }, { key: "updatedAt", label: "Updated" }]} />
    </Suspense>  );
}

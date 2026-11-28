import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Categories" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Categories" endpoint="/admin/blog-categories" permission="cms.read" newHref="/admin/cms/blog/categories/new" columns={[{ key: "name", label: "Name" }, { key: "slug", label: "Slug" }, { key: "createdAt", label: "Created" }]} />
    </Suspense>  );
}

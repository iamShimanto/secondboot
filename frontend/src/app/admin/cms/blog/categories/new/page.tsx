import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New blog category" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New blog category"} endpoint="/admin/blog-categories" permission={"content.create"} backHref={"/admin/cms/blog/categories"} fields={[{ name: "slug", label: "Slug", required: true }, { name: "name", label: "Category name", required: true }]} />
    </Suspense>  );
}

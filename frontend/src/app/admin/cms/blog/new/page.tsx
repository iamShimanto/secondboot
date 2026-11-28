import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/blogs" permission="cms.read" backHref="/admin/cms/blog" fields={[{ name: "slug", label: "Slug", required: true }, { name: "title", label: "Title", required: true }, { name: "bodyHtml", label: "Body (HTML)", type: "textarea" }, { name: "categoryId", label: "Category ID" }]} />
    </Suspense>  );
}

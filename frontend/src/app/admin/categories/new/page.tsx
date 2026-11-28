import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/categories" permission="categories.read" backHref="/admin/categories" fields={[{ name: "title", label: "Title", required: true }, { name: "slug", label: "Slug", required: true }, { name: "parentId", label: "Parent category ID", nullable: true, help: "Leave empty for a top-level category." }, { name: "description", label: "Description", type: "textarea" }]} />
    </Suspense>  );
}

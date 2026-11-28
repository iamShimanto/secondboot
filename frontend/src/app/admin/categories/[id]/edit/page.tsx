import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/categories/${id}`} permission={"categories.read"} backHref={"/admin/categories"} fields={[{ name: "title", label: "Title", required: true }, { name: "slug", label: "Slug", required: true }, { name: "parentId", label: "Parent category ID", nullable: true, help: "Leave empty for a top-level category." }, { name: "description", label: "Description", type: "textarea" }]} isEdit />
    </Suspense>
  );
}

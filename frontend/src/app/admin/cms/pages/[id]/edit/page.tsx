import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit page" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit page"} endpoint={`/admin/pages/${id}`} permission={"content.update"} backHref={"/admin/cms/pages"} fields={[{ name: "title", label: "Title", required: true }, { name: "bodyHtml", label: "Body (HTML)", type: "textarea", required: true }]} isEdit />
    </Suspense>  );
}

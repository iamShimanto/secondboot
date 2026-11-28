import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/pages" permission="cms.read" backHref="/admin/cms/pages" fields={[{ name: "slug", label: "Slug", required: true }, { name: "title", label: "Title", required: true }, { name: "bodyHtml", label: "Body (HTML)", type: "textarea", required: true }]} />
    </Suspense>  );
}

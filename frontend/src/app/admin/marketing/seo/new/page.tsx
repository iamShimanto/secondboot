import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New SEO entry" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New SEO entry"} endpoint="/admin/seo" permission={"content.create"} backHref={"/admin/marketing/seo"} fields={[{ name: "path", label: "Path", required: true, help: "E.g. /products." }, { name: "title", label: "Title" }, { name: "description", label: "Description", type: "textarea" }, { name: "canonicalUrl", label: "Canonical URL" }]} />
    </Suspense>  );
}

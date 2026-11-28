import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New redirect" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New redirect"} endpoint="/admin/redirects" permission={"content.create"} backHref={"/admin/marketing/redirects"} fields={[{ name: "fromSlug", label: "From slug", required: true }, { name: "toSlug", label: "To slug", required: true }]} />
    </Suspense>  );
}

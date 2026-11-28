import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Redirects" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Redirects" endpoint="/admin/redirects" permission="marketing.read" newHref="/admin/marketing/redirects/new" columns={[{ key: "fromSlug", label: "From" }, { key: "toSlug", label: "To" }, { key: "createdAt", label: "Created" }]} />
    </Suspense>  );
}

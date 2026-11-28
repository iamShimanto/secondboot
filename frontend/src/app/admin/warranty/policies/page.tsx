import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Policies" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Policies" endpoint="/admin/warranty/policies" permission="warranty.read" columns={[{ key: "id", label: "Claim / policy" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} newHref="/admin/warranty/policies/new" detailHref="/admin/warranty/policies/{id}" />
    </Suspense>  );
}

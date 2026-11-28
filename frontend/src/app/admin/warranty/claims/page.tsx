import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Claims" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Claims" endpoint="/admin/warranty/claims" permission="warranty.read" columns={[{ key: "id", label: "Claim / policy" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/warranty/claims/{id}" />
    </Suspense>  );
}

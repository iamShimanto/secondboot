import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Warranty" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Warranty" endpoint="/admin/settings/warranty" permission="settings.read" columns={[{ key: "id", label: "Claim / policy" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/settings/warranty/{id}" />
    </Suspense>  );
}

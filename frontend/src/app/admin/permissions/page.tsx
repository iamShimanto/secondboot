import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Permissions" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Permissions" endpoint="/admin/permissions" permission="permissions.read" columns={[{ key: "key", label: "Permission" }, { key: "domain", label: "Domain" }, { key: "action", label: "Action" }]} detailHref="/admin/permissions/{id}" />
    </Suspense>  );
}

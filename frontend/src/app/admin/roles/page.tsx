import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Roles" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Roles" endpoint="/admin/roles" permission="roles.read" columns={[{ key: "name", label: "Role" }, { key: "status", label: "Status" }]} newHref="/admin/roles/new" detailHref="/admin/roles/{id}" />
    </Suspense>  );
}

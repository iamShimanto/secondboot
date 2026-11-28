import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Notifications" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Notifications" endpoint="/admin/settings/notifications" permission="settings.read" columns={[{ key: "group", label: "Group" }, { key: "key", label: "Setting" }, { key: "updatedAt", label: "Updated" }]} detailHref="/admin/settings/notifications/{id}" />
    </Suspense>  );
}

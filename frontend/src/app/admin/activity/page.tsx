import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Activity" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Activity" endpoint="/admin/audit-logs" permission="activity.read" columns={[{ key: "action", label: "Action" }, { key: "entityType", label: "Entity" }, { key: "entityId", label: "Record" }, { key: "createdAt", label: "Time" }]} />
    </Suspense>  );
}

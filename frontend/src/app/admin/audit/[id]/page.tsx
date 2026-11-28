import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Audit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Audit" endpoint="/admin/audit-logs" permission="audit.read" columns={[{ key: "action", label: "Action" }, { key: "entityType", label: "Entity" }, { key: "entityId", label: "Record" }, { key: "createdAt", label: "Time" }]} />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Jobs" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Jobs" endpoint="/admin/integrations/jobs" permission="integrations.read" columns={[{ key: "jobName", label: "Job" }, { key: "status", label: "Status" }, { key: "startedAt", label: "Started" }, { key: "finishedAt", label: "Finished" }]} />
    </Suspense>
  );
}

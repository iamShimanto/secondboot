import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Tasks" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Tasks" endpoint="/admin/jobs" permission="tasks.read" columns={[{ key: "jobName", label: "Job" }, { key: "status", label: "Status" }, { key: "startedAt", label: "Started" }, { key: "finishedAt", label: "Finished" }]} />
    </Suspense>  );
}

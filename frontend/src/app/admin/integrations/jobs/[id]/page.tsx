import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Job" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Job"} endpoint={`/admin/integrations/jobs/${id}`} permission={"admin.read"} actions={[{ label: "Retry job", path: "/admin/jobs/{jobName}/retry", method: "POST", confirm: "Requeue this job\u2019s failed outbox events?" }]} />
    </Suspense>  );
}

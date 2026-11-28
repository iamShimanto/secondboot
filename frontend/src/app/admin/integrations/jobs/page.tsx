import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Jobs" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Jobs" endpoint="/admin/integrations/jobs" permission="integrations.read" columns={[{ key: "provider", label: "Provider" }, { key: "status", label: "Status" }, { key: "lastSuccessAt", label: "Last success" }]} detailHref="/admin/integrations/jobs/{id}" />
    </Suspense>  );
}

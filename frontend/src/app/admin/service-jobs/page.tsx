import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Service jobs" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Service jobs" endpoint="/admin/warranty-claims" permission="service-jobs.read" columns={[{ key: "id", label: "Job" }, { key: "claim", label: "Claim" }, { key: "technician", label: "Technician" }, { key: "status", label: "Status" }]} detailHref="/admin/warranty/claims/{id}" />
    </Suspense>  );
}

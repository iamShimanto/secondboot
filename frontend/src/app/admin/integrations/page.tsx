import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Integrations" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Integrations" endpoint="/admin/integrations" permission="integrations.read" columns={[{ key: "provider", label: "Provider" }, { key: "status", label: "Status" }, { key: "lastTestedAt", label: "Last tested" }, { key: "createdAt", label: "Created" }]} detailHref="/admin/integrations/{provider}" />
    </Suspense>  );
}

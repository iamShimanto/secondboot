import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Health" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Health" endpoint="/admin/integrations/health" permission="integrations.read" columns={[{ key: "provider", label: "Provider" }, { key: "status", label: "Status" }, { key: "lastSuccessAt", label: "Last success" }]} detailHref="/admin/integrations/health/{id}" />
    </Suspense>  );
}

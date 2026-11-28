import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Navigation" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Navigation" endpoint="/content/navigation" permission="cms.read" columns={[{ key: "label", label: "Label" }, { key: "url", label: "URL" }, { key: "sortOrder", label: "Order" }, { key: "createdAt", label: "Created" }]} />
    </Suspense>  );
}

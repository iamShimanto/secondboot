import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New export job" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New export job"} endpoint="/admin/export-jobs" permission={"finance.export"} backHref={"/admin/reports/exports"} fields={[{ name: "type", label: "Export type", type: "select", required: true, options: [{ value: "orders", label: "Orders" }, { value: "inventory", label: "Inventory" }, { value: "finance", label: "Finance" }] }, { name: "from", label: "From (ISO datetime)" }, { name: "to", label: "To (ISO datetime)" }]} />
    </Suspense>  );
}

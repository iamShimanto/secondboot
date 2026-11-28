import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New financial period" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New financial period"} endpoint="/admin/financial-periods" permission={"finance.create"} backHref={"/admin/finance/periods"} fields={[{ name: "name", label: "Period name", required: true }, { name: "startsAt", label: "Starts at (ISO datetime)", required: true }, { name: "endsAt", label: "Ends at (ISO datetime)", required: true }]} />
    </Suspense>  );
}

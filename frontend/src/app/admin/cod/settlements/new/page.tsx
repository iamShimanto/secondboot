import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New COD settlement" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New COD settlement"} endpoint="/admin/cod-settlements" permission={"fulfillment.cod"} backHref={"/admin/cod/settlements"} fields={[{ name: "periodStart", label: "Period start (ISO datetime)", required: true }, { name: "periodEnd", label: "Period end (ISO datetime)", required: true, help: "Settles every COLLECTED COD collection in this window." }]} />
    </Suspense>  );
}

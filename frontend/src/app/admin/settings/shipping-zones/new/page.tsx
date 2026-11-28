import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New shipping zone" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New shipping zone"} endpoint="/admin/shipping-zones" permission={"admin.settings"} backHref={"/admin/settings/shipping-zones"} fields={[{ name: "name", label: "Zone name", required: true }, { name: "divisions", label: "Divisions (comma-separated)", type: "stringArray", required: true, help: "E.g. Dhaka, Chattogram" }]} />
    </Suspense>  );
}

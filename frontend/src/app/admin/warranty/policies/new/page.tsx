import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/warranty-policies" permission="warranty.read" backHref="/admin/warranty/policies" fields={[{ name: "name", label: "Policy name", required: true }, { name: "description", label: "Description", type: "textarea" }, { name: "versions", label: "Versions (JSON)", type: "json", help: "[{\"durationDays\": 365, \"coverage\": {}}]" }]} />
    </Suspense>  );
}

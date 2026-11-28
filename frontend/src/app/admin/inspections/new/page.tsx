import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/inspections" permission="inspections.read" backHref="/admin/inspections" fields={[{ name: "name", label: "Name", required: true }, { name: "description", label: "Description", type: "textarea" }]} />
    </Suspense>  );
}

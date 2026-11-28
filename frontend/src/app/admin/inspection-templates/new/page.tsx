import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/inspection-templates" permission="inspection-templates.read" backHref="/admin/inspection-templates" fields={[{ name: "categoryId", label: "Category ID", required: true }, { name: "name", label: "Template name", required: true }, { name: "status", label: "Status" }, { name: "items", label: "Items (JSON)", type: "json", required: true, help: "[{\"key\": \"screen\", \"label\": \"Screen works\", \"type\": \"PASS_FAIL\", \"required\": true}]" }]} />
    </Suspense>  );
}

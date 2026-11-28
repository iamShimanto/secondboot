import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/variants" permission="variants.read" backHref="/admin/variants" fields={[{ name: "sku", label: "SKU", required: true }, { name: "modelId", label: "Model ID", required: true }, { name: "name", label: "Variant name", required: true }, { name: "trackingMode", label: "Tracking mode", type: "select", required: true, options: [{ value: "SERIALIZED", label: "Serialized" }, { value: "QUANTITY", label: "Quantity" }] }, { name: "status", label: "Status", type: "select", options: [{ value: "DRAFT", label: "Draft" }, { value: "ACTIVE", label: "Active" }, { value: "ARCHIVED", label: "Archived" }] }]} />
    </Suspense>  );
}

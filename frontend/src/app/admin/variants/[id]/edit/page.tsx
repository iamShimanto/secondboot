import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/variants/${id}`} permission={"variants.read"} backHref={"/admin/variants"} fields={[{ name: "sku", label: "SKU", required: true }, { name: "name", label: "Variant name", required: true }, { name: "trackingMode", label: "Tracking mode", type: "select", required: true, options: [{ value: "SERIALIZED", label: "Serialized" }, { value: "QUANTITY", label: "Quantity" }] }, { name: "status", label: "Status", type: "select", options: [{ value: "DRAFT", label: "Draft" }, { value: "ACTIVE", label: "Active" }, { value: "ARCHIVED", label: "Archived" }] }]} isEdit />
    </Suspense>
  );
}

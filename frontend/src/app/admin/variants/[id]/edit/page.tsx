import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/variants/${id}`} permission={"variants.read"} backHref={"/admin/variants"} fields={[{ name: "sku", label: "SKU", required: true }, { name: "modelId", label: "Model ID", required: true }, { name: "trackingMode", label: "Tracking mode", type: "select", required: true, options: [{ value: "SERIALIZED", label: "Serialized" }, { value: "QUANTITY", label: "Quantity" }] }]} isEdit />
    </Suspense>
  );
}

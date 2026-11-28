import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/attributes/${id}`} permission={"attributes.read"} backHref={"/admin/attributes"} fields={[{ name: "key", label: "Stable key", required: true }, { name: "label", label: "Label", required: true }, { name: "type", label: "Value type", type: "select", required: true, options: [{ value: "text", label: "Text" }, { value: "integer", label: "Integer" }, { value: "decimal", label: "Decimal" }, { value: "boolean", label: "Boolean" }, { value: "single-select", label: "Single select" }, { value: "multi-select", label: "Multi select" }] }, { name: "unit", label: "Unit" }]} isEdit />
    </Suspense>
  );
}

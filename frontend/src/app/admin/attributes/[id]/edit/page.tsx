import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/attributes/${id}`} permission={"attributes.read"} backHref={"/admin/attributes"} fields={[{ name: "key", label: "Stable key", required: true, help: "Lowercase snake_case only (a-z, 0-9, underscore)." }, { name: "label", label: "Label", required: true }, { name: "type", label: "Value type", type: "select", required: true, options: [{ value: "TEXT", label: "Text" }, { value: "INTEGER", label: "Integer" }, { value: "DECIMAL", label: "Decimal" }, { value: "BOOLEAN", label: "Boolean" }, { value: "DATE", label: "Date" }, { value: "SINGLE_SELECT", label: "Single select" }, { value: "MULTI_SELECT", label: "Multi select" }, { value: "RANGE", label: "Range" }, { value: "MEASUREMENT", label: "Measurement" }] }, { name: "unit", label: "Unit" }, { name: "required", label: "Required", type: "boolean" }, { name: "filterable", label: "Filterable", type: "boolean" }]} isEdit />
    </Suspense>
  );
}

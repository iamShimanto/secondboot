import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/parts/${id}`} permission={"parts.read"} backHref={"/admin/parts"} fields={[{ name: "sku", label: "Part SKU", required: true }, { name: "name", label: "Part name", required: true }, { name: "unitCost", label: "Unit cost (paisa)", type: "number", help: "Integer paisa; leave empty when unknown." }]} isEdit />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/units/${id}`} permission={"inventory.read"} backHref={"/admin/inventory/units"} fields={[{ name: "internalCode", label: "Internal code", required: true }, { name: "conditionId", label: "Condition ID", required: true }, { name: "binId", label: "Bin ID", nullable: true }]} isEdit />
    </Suspense>
  );
}

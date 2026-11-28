import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/purchase-orders/${id}`} permission={"purchases.read"} backHref={"/admin/purchases"} notice="Only DRAFT purchase orders can be edited — the server returns 409 for any other status. Use Submit / Approve / Receive from the order page instead." fields={[{ name: "supplierId", label: "Supplier ID", required: true }, { name: "warehouseId", label: "Warehouse ID", required: true }, { name: "currency", label: "Currency (3 letters)" }, { name: "lines", label: "Lines (JSON)", type: "json", required: true, help: "[{\"variantId\": \"…\", \"orderedQty\": 10, \"unitCost\": 50000}] — conditionId optional per line." }]} isEdit />
    </Suspense>
  );
}

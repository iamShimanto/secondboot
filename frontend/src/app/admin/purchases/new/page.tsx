import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/purchase-orders" permission="purchases.read" backHref="/admin/purchases" fields={[{ name: "supplierId", label: "Supplier ID", required: true }, { name: "warehouseId", label: "Warehouse ID", required: true }, { name: "currency", label: "Currency (3 letters)", help: "Defaults to BDT." }, { name: "lines", label: "Lines (JSON)", type: "json", required: true, help: "[{\"variantId\": \"…\", \"orderedQty\": 10, \"unitCost\": 50000}] — conditionId optional per line." }]} />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Barcodes" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Barcodes" endpoint="/admin/barcodes" permission="barcodes.read" columns={[{ key: "sku", label: "SKU / unit" }, { key: "barcode", label: "Barcode" }, { key: "labelType", label: "Label type" }]} detailHref="/admin/barcodes/{id}" />
    </Suspense>  );
}

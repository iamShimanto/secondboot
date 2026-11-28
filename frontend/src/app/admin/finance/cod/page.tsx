import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Cod" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Cod" endpoint="/admin/finance/cod" permission="finance.read" columns={[{ key: "shipment", label: "Shipment" }, { key: "expectedMinor", label: "Expected" }, { key: "collectedMinor", label: "Collected" }, { key: "status", label: "Status" }]} detailHref="/admin/finance/cod/{id}" />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Packing" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Packing" endpoint="/admin/packing" permission="packing.read" columns={[{ key: "id", label: "Package" }, { key: "order", label: "Order" }, { key: "status", label: "Status" }]} detailHref="/admin/packing/{id}" />
    </Suspense>  );
}

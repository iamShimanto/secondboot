import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Warehouses" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Warehouses" endpoint="/admin/warehouses" permission="warehouses.read" columns={[{ key: "code", label: "Code" }, { key: "name", label: "Name" }, { key: "status", label: "Status" }, { key: "onHand", label: "On-hand" }]} newHref="/admin/warehouses/new" detailHref="/admin/warehouses/{id}" />
    </Suspense>  );
}

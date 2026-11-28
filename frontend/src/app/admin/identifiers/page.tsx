import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Identifiers" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Identifiers" endpoint="/admin/units" permission="identifiers.read" columns={[{ key: "internalCode", label: "Unit" }, { key: "variant", label: "Variant" }, { key: "warehouse", label: "Warehouse" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Created" }]} detailHref="/admin/inventory/units/{id}" />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Movements" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Movements" endpoint="/admin/parts" permission="parts.read" columns={[{ key: "sku", label: "SKU" }, { key: "name", label: "Part" }, { key: "unitCost", label: "Unit cost" }, { key: "createdAt", label: "Created" }]} detailHref="/admin/parts/{id}" />
    </Suspense>  );
}

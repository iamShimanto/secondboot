import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Batches" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Batches" endpoint="/admin/batches" permission="inventory.read" columns={[{ key: "batchCode", label: "Batch" }, { key: "variant", label: "Variant" }, { key: "unitCost", label: "Unit cost" }, { key: "createdAt", label: "Created" }]} detailHref="/admin/inventory/batches/{id}" />
    </Suspense>  );
}

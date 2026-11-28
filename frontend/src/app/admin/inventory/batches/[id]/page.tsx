import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Batches" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Batches" endpoint="/admin/batches" permission="inventory.read" columns={[{ key: "batchCode", label: "Batch" }, { key: "variant", label: "Variant" }, { key: "unitCost", label: "Unit cost" }, { key: "createdAt", label: "Created" }]} />
    </Suspense>
  );
}

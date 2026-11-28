import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Parts" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Parts" endpoint="/admin/parts" permission="parts.read" columns={[{ key: "sku", label: "SKU" }, { key: "name", label: "Part" }, { key: "unitCost", label: "Unit cost" }, { key: "createdAt", label: "Created" }]} />
    </Suspense>
  );
}

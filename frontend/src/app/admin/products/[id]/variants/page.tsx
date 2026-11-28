import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Variants" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Variants" endpoint={`/admin/variants?modelId=${id}`} permission="products.read" columns={[{ key: "sku", label: "SKU" }, { key: "model", label: "Model" }, { key: "trackingMode", label: "Tracking" }, { key: "status", label: "Status" }]} />
    </Suspense>
  );
}

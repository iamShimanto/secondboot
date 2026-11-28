import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Export" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Export" endpoint="/admin/products/export" permission="products.read" columns={[{ key: "name", label: "Model" }, { key: "brand", label: "Brand" }, { key: "category", label: "Category" }, { key: "status", label: "Status" }, { key: "updatedAt", label: "Updated" }]} detailHref="/admin/products/export/{id}" />
    </Suspense>  );
}

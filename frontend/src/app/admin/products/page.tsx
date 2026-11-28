import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Products" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Products" endpoint="/admin/products" permission="products.read" columns={[{ key: "name", label: "Model" }, { key: "brand", label: "Brand" }, { key: "category", label: "Category" }, { key: "status", label: "Status" }, { key: "updatedAt", label: "Updated" }]} newHref="/admin/products/new" detailHref="/admin/products/{id}" />
    </Suspense>  );
}

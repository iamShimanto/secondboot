import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Categories" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Categories" endpoint="/admin/categories" permission="categories.read" columns={[{ key: "title", label: "Name" }, { key: "parent", label: "Parent" }, { key: "status", label: "Status" }, { key: "productCount", label: "Products" }, { key: "sortOrder", label: "Order" }]} newHref="/admin/categories/new" detailHref="/admin/categories/{id}" />
    </Suspense>  );
}

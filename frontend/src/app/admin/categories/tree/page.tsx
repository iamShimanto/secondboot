import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Tree" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Tree" endpoint="/admin/categories/tree" permission="categories.read" columns={[{ key: "title", label: "Name" }, { key: "parent", label: "Parent" }, { key: "status", label: "Status" }, { key: "productCount", label: "Products" }, { key: "sortOrder", label: "Order" }]} detailHref="/admin/categories/tree/{id}" />
    </Suspense>  );
}

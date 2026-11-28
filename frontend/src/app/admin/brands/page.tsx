import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Brands" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Brands" endpoint="/admin/brands" permission="brands.read" columns={[{ key: "name", label: "Name" }, { key: "slug", label: "Slug" }, { key: "modelCount", label: "Models" }, { key: "status", label: "Status" }]} newHref="/admin/brands/new" detailHref="/admin/brands/{id}" />
    </Suspense>  );
}

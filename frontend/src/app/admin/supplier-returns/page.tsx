import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Supplier returns" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Supplier returns" endpoint="/admin/supplier-returns" permission="supplier-returns.read" columns={[{ key: "supplier", label: "Supplier" }, { key: "status", label: "Status" }, { key: "reason", label: "Reason" }, { key: "createdAt", label: "Created" }]} newHref="/admin/supplier-returns/new" detailHref="/admin/supplier-returns/{id}" />
    </Suspense>  );
}

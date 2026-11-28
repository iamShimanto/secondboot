import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Coupons" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Coupons" endpoint="/admin/coupons" permission="coupons.read" columns={[{ key: "code", label: "Code" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Created" }]} newHref="/admin/coupons/new" detailHref="/admin/coupons/{id}" />
    </Suspense>  );
}

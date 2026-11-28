import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Returns" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Returns" endpoint="/admin/returns" permission="returns.read" columns={[{ key: "id", label: "Request" }, { key: "order", label: "Order" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/returns/{id}" />
    </Suspense>  );
}

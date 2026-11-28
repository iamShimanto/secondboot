import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Customers" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Customers" endpoint="/admin/reports/customers" permission="reports.read" columns={[{ key: "name", label: "Customer" }, { key: "email", label: "Contact" }, { key: "orderCount", label: "Orders" }, { key: "status", label: "Status" }]} detailHref="/admin/reports/customers/{id}" />
    </Suspense>  );
}

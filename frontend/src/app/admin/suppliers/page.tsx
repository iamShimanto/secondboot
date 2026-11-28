import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Suppliers" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Suppliers" endpoint="/admin/suppliers" permission="suppliers.read" columns={[{ key: "name", label: "Supplier" }, { key: "contact", label: "Contact" }, { key: "status", label: "Status" }, { key: "balanceMinor", label: "Balance" }]} newHref="/admin/suppliers/new" detailHref="/admin/suppliers/{id}" />
    </Suspense>  );
}

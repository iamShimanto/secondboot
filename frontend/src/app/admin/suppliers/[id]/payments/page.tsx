import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Payments" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Payments" endpoint={`/admin/supplier-payments?supplierId=${id}`} permission="suppliers.read" columns={[{ key: "reference", label: "Reference" }, { key: "supplier", label: "Supplier" }, { key: "amountMinor", label: "Amount" }, { key: "method", label: "Method" }, { key: "paidAt", label: "Paid" }]} />
    </Suspense>
  );
}

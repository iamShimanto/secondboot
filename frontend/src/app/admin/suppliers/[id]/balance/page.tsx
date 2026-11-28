import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Balance" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Balance" endpoint="/admin/finance/supplier-balances" permission="suppliers.read" columns={[{ key: "supplierName", label: "Supplier" }, { key: "poTotalMinor", label: "PO total" }, { key: "paidMinor", label: "Paid" }, { key: "balanceMinor", label: "Balance" }]} />
    </Suspense>
  );
}

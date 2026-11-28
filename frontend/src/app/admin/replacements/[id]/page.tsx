import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Replacements" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Replacements" endpoint="/admin/returns" permission="replacements.read" columns={[{ key: "orderId", label: "Order" }, { key: "status", label: "Status" }, { key: "reason", label: "Reason" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/returns/{id}" />
    </Suspense>
  );
}

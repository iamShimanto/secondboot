import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Claims" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Claims" endpoint="/admin/warranty-claims" permission="customers.read" columns={[{ key: "status", label: "Status" }, { key: "issue", label: "Issue" }, { key: "createdAt", label: "Created" }]} detailHref="/admin/warranty/claims/{id}" />
    </Suspense>
  );
}

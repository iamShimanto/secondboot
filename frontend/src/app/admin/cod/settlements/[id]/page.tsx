import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Settlements" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Settlements" endpoint="/admin/cod-settlements" permission="cod.read" columns={[{ key: "totalMinor", label: "Total" }, { key: "status", label: "Status" }, { key: "periodStart", label: "Period start" }, { key: "createdAt", label: "Created" }]} />
    </Suspense>
  );
}

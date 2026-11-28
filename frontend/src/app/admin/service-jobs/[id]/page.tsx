import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Service jobs" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Service jobs" endpoint="/admin/warranty-claims" permission="service-jobs.read" columns={[{ key: "id", label: "Claim" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Created" }]} />
    </Suspense>
  );
}

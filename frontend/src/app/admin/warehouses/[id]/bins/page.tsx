import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Bins" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      {/* List, not detail: GET /admin/warehouses/:id/bins returns
          { data: Bin[], meta } — AdminDetailPage expects a single object
          and showed "Not found" for the array. */}
      <AdminListPage title={"Bins"} endpoint={`/admin/warehouses/${id}/bins`} permission={"warehouses.read"} columns={[{ key: "code", label: "Bin" }, { key: "createdAt", label: "Created" }]} />
    </Suspense>
  );
}

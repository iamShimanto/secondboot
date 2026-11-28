import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage, AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Bins" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <>
      {/* List, not detail: GET /admin/warehouses/:id/bins returns { data: Bin[], meta }. */}
      <AdminListPage title={"Bins"} endpoint={`/admin/warehouses/${id}/bins`} permission={"warehouses.read"} columns={[{ key: "code", label: "Bin" }, { key: "createdAt", label: "Created" }]} />
      <AdminFormPage title={"Add bin"} endpoint={`/admin/warehouses/${id}/bins`} permission={"inventory.create"} backHref={"/admin/warehouses"} redirectTo={`/admin/warehouses/${id}/bins`} fields={[{ name: "code", label: "Bin code", required: true }]} />
      </>
    </Suspense>  );
}

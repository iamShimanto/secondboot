import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage, AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Attributes" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <>
      <AdminListPage title="Attributes" endpoint={`/admin/categories/${id}/attributes`} permission="categories.read" columns={[{ key: "attributeId", label: "Attribute" }, { key: "level", label: "Level" }, { key: "required", label: "Required" }, { key: "sortOrder", label: "Order" }]} />
      <AdminFormPage title={"Assign attributes"} endpoint={`/admin/categories/${id}/attributes`} permission={"catalog.update"} backHref={"/admin/categories"} redirectTo={`/admin/categories/${id}/attributes`} fields={[{ name: "attributes", label: "Attributes (JSON)", type: "json", required: true, help: "[{\"attributeId\": \"…\", \"level\": \"MODEL\", \"required\": true}] — level is MODEL, VARIANT or UNIT." }]} />
      </>
    </Suspense>  );
}

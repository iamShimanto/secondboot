import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/products/${id}`} permission={"products.read"} backHref={"/admin/products"} fields={[{ name: "name", label: "Model name", required: true }, { name: "slug", label: "Slug", required: true }, { name: "brandId", label: "Brand ID", required: true, help: "Select the brand from the brand search control in the full editor." }, { name: "categoryId", label: "Category ID", required: true }, { name: "description", label: "Description", type: "textarea" }]} isEdit />
    </Suspense>
  );
}

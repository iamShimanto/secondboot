import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Attributes" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Attributes"} endpoint={`/admin/models/${id}/attributes`} permission={"catalog.update"} backHref={"/admin/products"} redirectTo={`/admin/products/${id}`} fields={[{ name: "values", label: "Attribute values (JSON)", type: "json", required: true, help: "{\"screen_size\": \"6.5 inch\"} — attribute key to value." }]} />
    </Suspense>  );
}

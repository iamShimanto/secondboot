import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/suppliers/${id}`} permission={"suppliers.read"} backHref={"/admin/suppliers"} fields={[{ name: "name", label: "Supplier name", required: true }, { name: "contactName", label: "Contact name" }, { name: "email", label: "Email" }, { name: "phone", label: "Phone" }, { name: "terms", label: "Terms", type: "textarea" }]} isEdit />
    </Suspense>
  );
}

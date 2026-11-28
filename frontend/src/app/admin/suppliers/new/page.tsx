import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/suppliers" permission="suppliers.read" backHref="/admin/suppliers" fields={[{ name: "name", label: "Supplier name", required: true }, { name: "contactName", label: "Contact name" }, { name: "email", label: "Email" }, { name: "phone", label: "Phone" }, { name: "terms", label: "Terms", type: "textarea" }]} />
    </Suspense>  );
}

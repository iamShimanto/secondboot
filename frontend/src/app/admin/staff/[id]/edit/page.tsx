import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/staff/${id}`} permission={"staff.read"} backHref={"/admin/staff"} fields={[{ name: "name", label: "Full name", required: true }, { name: "email", label: "Email", required: true }, { name: "role", label: "Role", type: "select", options: [{ value: "inventory", label: "Inventory / warehouse" }, { value: "purchasing", label: "Purchasing" }, { value: "technician", label: "Technician" }, { value: "fulfillment", label: "Fulfillment" }, { value: "finance", label: "Finance" }, { value: "support", label: "Support" }, { value: "content", label: "Content / marketing" }] }]} isEdit />
    </Suspense>
  );
}

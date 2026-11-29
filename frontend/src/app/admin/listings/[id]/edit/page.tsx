import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/listings/${id}`} permission={"listings.read"} backHref={"/admin/listings"} fields={[{ name: "title", label: "Title", required: true }, { name: "description", label: "Description", type: "textarea", nullable: true }, { name: "priceMinor", label: "Price (paisa, integer)", type: "number", required: true, help: "Enter integer paisa. 100000 paisa = ৳1,000." }, { name: "compareAtMinor", label: "Compare-at price (paisa)", type: "number", nullable: true }, { name: "status", label: "Status", type: "select", options: [{ value: "DRAFT", label: "Draft" }, { value: "READY", label: "Ready" }, { value: "PUBLISHED", label: "Published" }, { value: "UNPUBLISHED", label: "Unpublished" }] }, { name: "warrantyPolicyVersionId", label: "Warranty policy version ID", nullable: true }]} isEdit />
    </Suspense>
  );
}

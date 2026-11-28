import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/listings/${id}`} permission={"listings.read"} backHref={"/admin/listings"} fields={[{ name: "variantId", label: "Variant ID", required: true }, { name: "conditionId", label: "Condition ID", required: true }, { name: "priceMinor", label: "Price (paisa, integer)", type: "number", required: true, help: "Enter integer paisa. 100000 paisa = \u09f31,000." }, { name: "warrantyPolicyVersionId", label: "Warranty policy version ID" }, { name: "publicDisclosure", label: "Public disclosure", type: "textarea" }]} isEdit />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/listings" permission="listings.read" backHref="/admin/listings" fields={[{ name: "variantId", label: "Variant ID", required: true }, { name: "conditionId", label: "Condition ID", required: true }, { name: "unitId", label: "Unit ID", nullable: true, help: "Required for SERIALIZED variants — the unit being listed. Leave empty for QUANTITY variants." }, { name: "title", label: "Title", required: true }, { name: "description", label: "Description", type: "textarea" }, { name: "priceMinor", label: "Price (paisa, integer)", type: "number", required: true, help: "Enter integer paisa. 100000 paisa = ৳1,000." }, { name: "compareAtMinor", label: "Compare-at price (paisa)", type: "number" }, { name: "warrantyPolicyVersionId", label: "Warranty policy version ID", nullable: true }]} />
    </Suspense>  );
}

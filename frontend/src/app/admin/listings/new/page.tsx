import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/listings" permission="listings.read" backHref="/admin/listings" fields={[{ name: "variantId", label: "Variant ID", required: true }, { name: "conditionId", label: "Condition ID", required: true }, { name: "priceMinor", label: "Price (paisa, integer)", type: "number", required: true, help: "Enter integer paisa. 100000 paisa = \u09f31,000." }, { name: "warrantyPolicyVersionId", label: "Warranty policy version ID" }, { name: "publicDisclosure", label: "Public disclosure", type: "textarea" }]} />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/promotions" permission="promotions.read" backHref="/admin/promotions" fields={[{ name: "name", label: "Promotion name", required: true }, { name: "discountType", label: "Discount type", type: "select", options: [{ value: "percent", label: "Percent" }, { value: "fixed", label: "Fixed amount (paisa)" }] }, { name: "discountValue", label: "Discount value", type: "number" }, { name: "minSpendMinor", label: "Minimum spend (paisa)", type: "number" }]} />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/coupons" permission="coupons.read" backHref="/admin/coupons" fields={[{ name: "code", label: "Coupon code", required: true }, { name: "discountType", label: "Discount type", type: "select", required: true, options: [{ value: "PERCENT", label: "Percent" }, { value: "FIXED", label: "Fixed amount (paisa)" }] }, { name: "discountValue", label: "Discount value", type: "number", required: true, help: "1–100 for percent, integer paisa for fixed." }, { name: "usageLimit", label: "Global use limit", type: "number" }, { name: "minSpendMinor", label: "Minimum spend (paisa)", type: "number" }, { name: "maxDiscountMinor", label: "Maximum discount (paisa)", type: "number" }, { name: "startsAt", label: "Starts at (ISO datetime)" }, { name: "endsAt", label: "Ends at (ISO datetime)" }]} />
    </Suspense>  );
}

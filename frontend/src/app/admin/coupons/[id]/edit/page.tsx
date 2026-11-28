import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit coupon" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit coupon"} endpoint={`/admin/coupons/${id}`} permission={"pricing.update"} backHref={"/admin/coupons"} fields={[{ name: "discountType", label: "Discount type", type: "select", options: [{ value: "PERCENT", label: "Percent" }, { value: "FIXED", label: "Fixed amount (paisa)" }] }, { name: "discountValue", label: "Discount value", type: "number", help: "1–100 for percent, integer paisa for fixed." }, { name: "usageLimit", label: "Global use limit", type: "number" }, { name: "minSpendMinor", label: "Minimum spend (paisa)", type: "number" }, { name: "maxDiscountMinor", label: "Maximum discount (paisa)", type: "number" }, { name: "startsAt", label: "Starts at (ISO datetime)" }, { name: "endsAt", label: "Ends at (ISO datetime)" }]} isEdit />
    </Suspense>  );
}

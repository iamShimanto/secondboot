import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/promotions/${id}`} permission={"promotions.read"} backHref={"/admin/promotions"} fields={[{ name: "title", label: "Promotion title", required: true }, { name: "code", label: "Code" }, { name: "discountType", label: "Discount type", type: "select", required: true, options: [{ value: "PERCENT", label: "Percent" }, { value: "FIXED", label: "Fixed amount (paisa)" }] }, { name: "discountValue", label: "Discount value", type: "number", required: true, help: "1–100 for percent, integer paisa for fixed." }, { name: "minSpendMinor", label: "Minimum spend (paisa)", type: "number" }, { name: "maxDiscountMinor", label: "Maximum discount (paisa)", type: "number" }, { name: "usageLimit", label: "Usage limit", type: "number" }, { name: "startsAt", label: "Starts at (ISO datetime)" }, { name: "endsAt", label: "Ends at (ISO datetime)" }]} isEdit />
    </Suspense>
  );
}

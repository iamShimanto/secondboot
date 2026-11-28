import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/promotions/${id}`} permission={"promotions.read"} backHref={"/admin/promotions"} fields={[{ name: "name", label: "Promotion name", required: true }, { name: "discountType", label: "Discount type", type: "select", options: [{ value: "percent", label: "Percent" }, { value: "fixed", label: "Fixed amount (paisa)" }] }, { name: "discountValue", label: "Discount value", type: "number" }, { name: "minSpendMinor", label: "Minimum spend (paisa)", type: "number" }]} isEdit />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/expenses" permission="finance.read" backHref="/admin/finance/expenses" fields={[{ name: "category", label: "Category", required: true }, { name: "amountMinor", label: "Amount (paisa)", type: "number", required: true }, { name: "description", label: "Description", type: "textarea" }]} />
    </Suspense>  );
}

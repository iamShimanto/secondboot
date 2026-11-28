import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "COD settlement" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"COD settlement"} endpoint={`/admin/cod-settlements/${id}`} permission={"fulfillment.cod"} actions={[{ label: "Reconcile settlement", path: "/admin/cod-settlements/{id}/reconcile", method: "POST", confirm: "Reconcile this settlement against the remitted total?", fields: [{ name: "remittedTotalMinor", label: "Remitted total (paisa)", type: "number", help: "Leave empty to reconcile at the settlement total." }, { name: "adjustments", label: "Adjustments (JSON)", type: "json", help: "[{\"amountMinor\": -5000, \"reason\": \"…\"}]" }] }]} />
    </Suspense>  );
}

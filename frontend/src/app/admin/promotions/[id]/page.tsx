import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Promotions" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Promotions"} endpoint={`/admin/promotions/${id}`} permission={"promotions.read"} editHref={`/admin/promotions/${id}/edit`} actions={[{ label: "Activate promotion", path: "/admin/promotions/{id}/activate", method: "POST", confirm: "Activate this promotion?" }, { label: "Deactivate promotion", path: "/admin/promotions/{id}/deactivate", method: "POST", confirm: "Deactivate this promotion?", reason: true }, { label: "Schedule promotion", path: "/admin/promotions/{id}/schedule", method: "POST", confirm: "Set this promotion's schedule?", fields: [{ name: "startsAt", label: "Starts at (ISO datetime)" }, { name: "endsAt", label: "Ends at (ISO datetime)" }] }]} />
    </Suspense>
  );
}

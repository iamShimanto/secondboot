import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Coupons" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Coupons"} endpoint={`/admin/coupons/${id}`} permission={"coupons.read"} editHref={`/admin/coupons/${id}/edit`} actions={[{ label: "Deactivate coupon", path: "/admin/coupons/{id}/deactivate", method: "POST", confirm: "Deactivate this coupon? It can no longer be redeemed.", reason: true, danger: true }]} />
    </Suspense>
  );
}

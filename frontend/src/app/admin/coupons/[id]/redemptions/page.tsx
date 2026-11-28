import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Redemptions" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      {/* List, not detail: GET /admin/coupons/:id/redemptions returns
          { data: CouponRedemption[], meta } — AdminDetailPage expects a
          single object and showed "Not found" for the empty array. */}
      <AdminListPage title={"Redemptions"} endpoint={`/admin/coupons/${id}/redemptions`} permission={"coupons.read"} columns={[{ key: "orderId", label: "Order" }, { key: "userId", label: "Customer" }, { key: "amountMinor", label: "Discount" }, { key: "createdAt", label: "Date" }]} />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Shipping zones" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Shipping zones" endpoint={`/admin/shipping-zones/${id}/rates`} permission="settings.read" newHref={`/admin/settings/shipping-zones/${id}/rates/new`} columns={[{ key: "priceMinor", label: "Price" }, { key: "minOrderMinor", label: "Min order" }, { key: "freeAboveMinor", label: "Free above" }, { key: "active", label: "Active" }, { key: "createdAt", label: "Created" }]} />
    </Suspense>
  );
}

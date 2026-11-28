import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Shipping zones" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Shipping zones" endpoint="/admin/shipping-zones" permission="settings.read" newHref="/admin/settings/shipping-zones/new" columns={[{ key: "name", label: "Zone" }, { key: "createdAt", label: "Created" }, { key: "updatedAt", label: "Updated" }]} detailHref="/admin/settings/shipping-zones/{id}" />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Pickups" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Pickups" endpoint="/admin/pickups" permission="pickups.read" columns={[{ key: "id", label: "Pickup" }, { key: "claim", label: "Claim / return" }, { key: "provider", label: "Provider" }, { key: "status", label: "Status" }]} detailHref="/admin/pickups/{id}" />
    </Suspense>  );
}

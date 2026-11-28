import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Movements" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Movements" endpoint="/admin/movements" permission="inventory.read" columns={[{ key: "quantity", label: "Qty" }, { key: "reason", label: "Reason" }, { key: "fromStatus", label: "From" }, { key: "toStatus", label: "To" }, { key: "sourceType", label: "Source" }, { key: "createdAt", label: "Date" }]} />
    </Suspense>  );
}

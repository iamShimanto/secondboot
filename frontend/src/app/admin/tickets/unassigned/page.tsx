import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Unassigned" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Unassigned" endpoint="/admin/tickets/unassigned" permission="tickets.read" columns={[{ key: "subject", label: "Subject" }, { key: "customer", label: "Customer" }, { key: "priority", label: "Priority" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} detailHref="/admin/tickets/unassigned/{id}" />
    </Suspense>  );
}

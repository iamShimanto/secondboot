import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountPage } from "@/components/templates";

export const metadata: Metadata = { title: "Tickets" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AccountPage title="Tickets" endpoint="/account/tickets" columns={[{ key: "subject", label: "Subject" }, { key: "status", label: "Status" }, { key: "priority", label: "Priority" }, { key: "createdAt", label: "Date" }]} newHref="/account/tickets/new" detailHref="/account/tickets/{id}" />
    </Suspense>  );
}

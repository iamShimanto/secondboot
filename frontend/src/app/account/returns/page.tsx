import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountPage } from "@/components/templates";

export const metadata: Metadata = { title: "Returns" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AccountPage title="Returns" endpoint="/account/returns" columns={[{ key: "id", label: "Request" }, { key: "order", label: "Order" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} newHref="/account/returns/new" detailHref="/account/returns/{id}" />
    </Suspense>  );
}

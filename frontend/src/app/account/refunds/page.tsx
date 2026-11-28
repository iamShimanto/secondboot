import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountPage } from "@/components/templates";

export const metadata: Metadata = { title: "Refunds" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AccountPage title="Refunds" endpoint="/account/refunds" columns={[{ key: "id", label: "Refund" }, { key: "amountMinor", label: "Amount" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} detailHref="/account/refunds/{id}" />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountPage } from "@/components/templates";

export const metadata: Metadata = { title: "Warranty" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AccountPage title="Warranty" endpoint="/account/warranty-claims" columns={[{ key: "id", label: "Claim" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} newHref="/account/warranty/new" detailHref="/account/warranty/{id}" />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountPage } from "@/components/templates";

export const metadata: Metadata = { title: "Addresses" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AccountPage title="Addresses" endpoint="/account/addresses" columns={[{ key: "recipient", label: "Recipient" }, { key: "phone", label: "Phone" }, { key: "division", label: "Division" }, { key: "district", label: "District" }, { key: "isDefault", label: "Default" }]} newHref="/account/addresses/new" detailHref="/account/addresses/{id}" />
    </Suspense>  );
}

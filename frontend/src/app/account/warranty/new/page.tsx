import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountRequestForm } from "@/components/account-sections";

export const metadata: Metadata = { title: "New warranty claim" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AccountRequestForm title="New warranty claim" endpoint="/account/warranty-claims" fields={[{ name: "orderItemId", label: "Order item ID", required: true }, { name: "issue", label: "Describe the issue", type: "textarea", required: true }]} successHref="/account/warranty" />
    </Suspense>  );
}

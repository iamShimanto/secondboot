import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountRequestForm } from "@/components/account-sections";

export const metadata: Metadata = { title: "New support ticket" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      {/* POST /account/tickets takes {subject, body, orderId?, priority?} — there
          is no `category` or `message` field, and a non-UUID orderId is dropped
          instead of being sent (the backend 422s on it). */}
      <AccountRequestForm title="New support ticket" endpoint="/account/tickets" fields={[{ name: "subject", label: "Subject", required: true }, { name: "orderId", label: "Related order ID (UUID)", help: "Optional. Leave empty or paste the order UUID — an SB- number is not accepted here." }, { name: "body", label: "Message", type: "textarea", required: true }]} successHref="/account/tickets" omitNonUuidOrderId />
    </Suspense>  );
}

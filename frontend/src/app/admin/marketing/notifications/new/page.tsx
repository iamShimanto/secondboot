import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New notification template" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New notification template"} endpoint="/admin/notification-templates" permission={"content.create"} backHref={"/admin/marketing/notifications"} fields={[{ name: "key", label: "Template key", required: true }, { name: "channel", label: "Channel", type: "select", required: true, options: [{ value: "EMAIL", label: "Email" }, { value: "SMS", label: "SMS" }, { value: "IN_APP", label: "In-app" }] }, { name: "subject", label: "Subject" }, { name: "body", label: "Body", type: "textarea", required: true }, { name: "version", label: "Version", type: "number" }]} />
    </Suspense>  );
}

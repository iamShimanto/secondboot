import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New policy version" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New policy version"} endpoint="/admin/policy-versions" permission={"content.create"} backHref={"/admin/cms/policies"} fields={[{ name: "type", label: "Policy type", type: "select", required: true, options: [{ value: "TERMS", label: "Terms" }, { value: "PRIVACY", label: "Privacy" }, { value: "RETURN", label: "Return" }, { value: "WARRANTY", label: "Warranty" }, { value: "SHIPPING", label: "Shipping" }] }, { name: "bodyHtml", label: "Body (HTML)", type: "textarea", required: true }]} />
    </Suspense>  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Identifiers" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Identifiers" endpoint="/admin/identifiers" permission="identifiers.read" columns={[{ key: "type", label: "Type" }, { key: "issuer", label: "Issuer" }, { key: "maskedValue", label: "Value" }, { key: "status", label: "Status" }]} detailHref="/admin/identifiers/{id}" />
    </Suspense>  );
}

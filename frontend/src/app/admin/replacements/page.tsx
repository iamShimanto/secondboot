import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Replacements" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Replacements" endpoint="/admin/replacements" permission="replacements.read" columns={[{ key: "id", label: "Replacement" }, { key: "claim", label: "Claim" }, { key: "status", label: "Status" }]} detailHref="/admin/replacements/{id}" />
    </Suspense>  );
}

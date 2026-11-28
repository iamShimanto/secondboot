import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/bundles" permission="bundles.read" backHref="/admin/bundles" fields={[{ name: "name", label: "Name", required: true }, { name: "slug", label: "Slug" }, { name: "description", label: "Description", type: "textarea" }, { name: "items", label: "Items (JSON)", type: "json", required: true, help: "[{\"variantId\": \"…\", \"quantity\": 1}] — at least one item." }]} />
    </Suspense>  );
}

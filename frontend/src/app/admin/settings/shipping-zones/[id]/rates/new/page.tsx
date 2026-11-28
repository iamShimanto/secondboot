import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New shipping rate" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New shipping rate"} endpoint={`/admin/shipping-zones/${id}/rates`} permission={"admin.settings"} backHref={`/admin/settings/shipping-zones/${id}`} fields={[{ name: "minOrderMinor", label: "Minimum order (paisa)", type: "number", required: true }, { name: "priceMinor", label: "Price (paisa)", type: "number", required: true }, { name: "freeAboveMinor", label: "Free above (paisa)", type: "number" }]} />
    </Suspense>  );
}

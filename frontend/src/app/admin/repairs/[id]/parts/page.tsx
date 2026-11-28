import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Parts" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Parts"} endpoint={`/admin/repairs/${id}/parts`} permission={"quality.repair"} backHref={"/admin/repairs"} redirectTo={`/admin/repairs/${id}`} fields={[{ name: "partId", label: "Part ID", required: true }, { name: "quantity", label: "Quantity", type: "number", required: true }]} />
    </Suspense>  );
}

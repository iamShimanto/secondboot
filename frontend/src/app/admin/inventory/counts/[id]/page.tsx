import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Counts" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Counts"} endpoint={`/admin/counts/${id}`} permission={"inventory.read"} actions={[{ label: "Approve count", path: "/admin/counts/{id}/approve", method: "POST", confirm: "Approve this count? Stock is corrected to the counted quantities." }, { label: "Complete count", path: "/admin/counts/{id}/complete", method: "POST", confirm: "Mark this count complete?" }]} />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Listings" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Listings"} endpoint={`/admin/listings/${id}`} permission={"listings.read"} actions={[{ label: "Publish", path: "/admin/listings/${id}/publish", method: "POST", confirm: "Publish this listing? Eligibility (QC, stock, required attributes) is checked by the server." }, { label: "Unpublish", path: "/admin/listings/${id}/unpublish", method: "POST", confirm: "Unpublish this listing?", reason: true }]} />
    </Suspense>
  );
}

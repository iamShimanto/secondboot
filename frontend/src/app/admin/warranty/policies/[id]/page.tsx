import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Policies" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Policies"} endpoint={`/admin/warranty/policies/${id}`} permission={"warranty.read"} actions={[]} />
    </Suspense>
  );
}

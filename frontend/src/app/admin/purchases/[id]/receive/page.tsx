import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Receive" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Receive"} endpoint={`/admin/purchases/${id}/receive`} permission={"purchases.read"} actions={[{ label: "Record receipt", path: "/admin/purchases/${id}/receive/receive", method: "POST", confirm: "Record receipt of the received lines? Stock is created atomically." }]} />
    </Suspense>
  );
}

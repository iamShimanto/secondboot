import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Claims" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Claims"} endpoint={`/admin/customers/${id}/claims`} permission={"customers.read"} actions={[{ label: "Suspend customer", path: "/admin/customers/${id}/claims/suspend", method: "POST", confirm: "Suspend this customer account?", reason: true, danger: true }]} />
    </Suspense>
  );
}

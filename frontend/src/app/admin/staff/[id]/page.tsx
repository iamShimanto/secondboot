import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Staff" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Staff"} endpoint={`/admin/staff/${id}`} permission={"staff.read"} actions={[{ label: "Revoke sessions", path: "/admin/staff/${id}/revoke-sessions", method: "POST", confirm: "Revoke all sessions for this staff member?", reason: true, danger: true }]} />
    </Suspense>
  );
}

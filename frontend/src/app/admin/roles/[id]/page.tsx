import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Roles" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Roles"} endpoint={`/admin/roles/${id}`} permission={"roles.read"} actions={[{ label: "Revoke affected sessions", path: "/admin/roles/${id}/revoke-sessions", method: "POST", confirm: "Revoke sessions of users with this role?", reason: true }]} />
    </Suspense>
  );
}

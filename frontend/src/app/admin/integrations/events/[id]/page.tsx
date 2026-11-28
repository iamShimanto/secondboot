import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Events" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Events"} endpoint={`/admin/integrations/events/${id}`} permission={"integrations.read"} actions={[{ label: "Test connection", path: "/admin/integrations/events/${id}/test", method: "POST", confirm: "Test the connection to this provider?" }]} />
    </Suspense>
  );
}

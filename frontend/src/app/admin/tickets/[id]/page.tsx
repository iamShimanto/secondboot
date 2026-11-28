import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Tickets" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Tickets"} endpoint={`/admin/tickets/${id}`} permission={"tickets.read"} actions={[{ label: "Reply", path: "/admin/tickets/{id}/reply", method: "POST", confirm: "Send this reply to the customer?", fields: [{ name: "body", label: "Reply", type: "textarea", required: true }] }, { label: "Assign", path: "/admin/tickets/{id}/assign", method: "POST", confirm: "Assign this ticket?", fields: [{ name: "assigneeId", label: "Assignee (staff ID)", required: true }] }, { label: "Reopen ticket", path: "/admin/tickets/{id}/reopen", method: "POST", confirm: "Reopen this ticket?" }, { label: "Close ticket", path: "/admin/tickets/{id}/close", method: "POST", confirm: "Close this ticket?", reason: true }]} />
    </Suspense>
  );
}

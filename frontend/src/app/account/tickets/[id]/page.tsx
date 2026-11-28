import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountRecordDetail, TicketReplyForm } from "@/components/account-sections";

export const metadata: Metadata = { title: "Tickets" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AccountRecordDetail title={"Tickets"} endpoint={`/account/tickets/${id}`} extra={<TicketReplyForm id={id} />} />
    </Suspense>  );
}

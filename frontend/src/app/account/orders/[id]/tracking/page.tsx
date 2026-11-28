import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountRecordDetail } from "@/components/account-sections";

export const metadata: Metadata = { title: "Tracking" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AccountRecordDetail title={"Tracking"} endpoint={`/account/orders/${id}/tracking`} />
    </Suspense>
  );
}

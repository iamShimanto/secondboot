import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AccountPage } from "@/components/templates";

export const metadata: Metadata = { title: "Warranty" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AccountPage title="Warranty" endpoint="/account/warranty-claims" columns={[{ key: "id", label: "Claim" }, { key: "status", label: "Status" }, { key: "createdAt", label: "Date" }]} />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Journals" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Journals" endpoint="/admin/ledger/journals" permission="finance.read" columns={[{ key: "sourceType", label: "Source" }, { key: "status", label: "Status" }, { key: "memo", label: "Memo" }, { key: "createdAt", label: "Date" }]} />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Policies" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Policies" endpoint="/admin/policy-versions" permission="cms.read" columns={[{ key: "type", label: "Policy" }, { key: "version", label: "Version" }, { key: "effectiveAt", label: "Effective" }, { key: "createdAt", label: "Created" }]} />
    </Suspense>
  );
}

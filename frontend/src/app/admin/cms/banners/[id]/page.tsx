import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Banners" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Banners" endpoint="/admin/banners" permission="cms.read" columns={[{ key: "title", label: "Title" }, { key: "position", label: "Position" }, { key: "status", label: "Status" }, { key: "updatedAt", label: "Updated" }]} />
    </Suspense>
  );
}

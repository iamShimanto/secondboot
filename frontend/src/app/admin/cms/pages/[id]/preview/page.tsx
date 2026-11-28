import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Preview" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Preview" endpoint="/admin/pages" permission="cms.read" columns={[{ key: "slug", label: "Slug" }, { key: "title", label: "Title" }, { key: "status", label: "Status" }, { key: "updatedAt", label: "Updated" }]} />
    </Suspense>
  );
}

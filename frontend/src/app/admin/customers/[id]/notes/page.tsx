import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Notes" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      {/* List, not detail: GET /admin/customers/:id/notes returns
          { data: CustomerNote[], meta } — AdminDetailPage expects a single
          object and showed "Not found" for the empty array. The old
          "Suspend customer" action is dropped with it: no
          POST /admin/customers/:id/notes/suspend endpoint exists. */}
      <AdminListPage title={"Notes"} endpoint={`/admin/customers/${id}/notes`} permission={"customers.read"} columns={[{ key: "body", label: "Note" }, { key: "authorId", label: "Author" }, { key: "createdAt", label: "Date" }]} />
    </Suspense>
  );
}

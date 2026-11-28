import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage, AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Notes" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <>
      {/* List, not detail: GET /admin/customers/:id/notes returns { data: CustomerNote[], meta }. There is no suspend-customer endpoint by design — notes are the only action here. */}
      <AdminListPage title={"Notes"} endpoint={`/admin/customers/${id}/notes`} permission={"customers.read"} columns={[{ key: "body", label: "Note" }, { key: "authorId", label: "Author" }, { key: "createdAt", label: "Date" }]} />
      <AdminFormPage title={"Add note"} endpoint={`/admin/customers/${id}/notes`} permission={"crm.create"} backHref={"/admin/customers"} redirectTo={`/admin/customers/${id}/notes`} notice="There is no suspend-customer endpoint by design — customer notes are the only action on this page." fields={[{ name: "body", label: "Note", type: "textarea", required: true }]} />
      </>
    </Suspense>  );
}

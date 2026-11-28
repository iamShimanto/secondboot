import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit Edit" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit Edit"} endpoint={`/admin/staff/${id}`} permission={"staff.read"} backHref={"/admin/staff"} notice="Role changes are made from the staff detail page (Change role) — this form edits name and email only." fields={[{ name: "fullName", label: "Full name", required: true }, { name: "email", label: "Email", required: true }]} isEdit />
    </Suspense>
  );
}

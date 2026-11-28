import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/staff" permission="staff.read" backHref="/admin/staff" fields={[{ name: "fullName", label: "Full name", required: true }, { name: "email", label: "Email", required: true }, { name: "password", label: "Password", type: "password", required: true, help: "At least 8 characters." }, { name: "roleNames", label: "Roles (comma-separated)", type: "stringArray", required: true, help: "E.g. INVENTORY, PURCHASING — see Roles for the full list." }]} />
    </Suspense>  );
}

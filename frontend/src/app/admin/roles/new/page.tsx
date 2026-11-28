import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/roles" permission="roles.read" backHref="/admin/roles" fields={[{ name: "name", label: "Role name", required: true }, { name: "description", label: "Description", type: "textarea" }, { name: "permissionKeys", label: "Permission keys (comma-separated)", type: "stringArray", required: true, help: "E.g. catalog.read, catalog.update — see Permissions for the full registry." }]} />
    </Suspense>  );
}

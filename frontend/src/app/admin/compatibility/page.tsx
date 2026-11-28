import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Compatibility" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Compatibility" endpoint="/admin/compatibility" permission="compatibility.read" columns={[{ key: "variant", label: "Variant" }, { key: "compatibleVariant", label: "Compatible with" }, { key: "note", label: "Note" }, { key: "createdAt", label: "Created" }]} />
    </Suspense>  );
}

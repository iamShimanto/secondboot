import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Periods" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Periods" endpoint="/admin/financial-periods" permission="finance.read" newHref="/admin/finance/periods/new" columns={[{ key: "name", label: "Period" }, { key: "startsAt", label: "Starts" }, { key: "endsAt", label: "Ends" }, { key: "closedAt", label: "Closed" }]} />
    </Suspense>  );
}

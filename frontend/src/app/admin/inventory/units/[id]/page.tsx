import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Units" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Units"} endpoint={`/admin/units/${id}`} permission={"inventory.read"} actions={[{ label: "Change status", path: "/admin/units/{id}/status", method: "POST", confirm: "Change this unit's status?", fields: [{ name: "toStatus", label: "New status", type: "select", required: true, options: [{ value: "RECEIVED", label: "Received" }, { value: "QUARANTINE", label: "Quarantine" }, { value: "INSPECTION", label: "Inspection" }, { value: "REPAIR", label: "Repair" }, { value: "REINSPECTION", label: "Re-inspection" }, { value: "QC_APPROVED", label: "QC approved" }, { value: "AVAILABLE", label: "Available" }, { value: "RESERVED", label: "Reserved" }, { value: "ALLOCATED", label: "Allocated" }, { value: "DISPATCHED", label: "Dispatched" }, { value: "SOLD", label: "Sold" }, { value: "DAMAGED", label: "Damaged" }, { value: "SUPPLIER_RETURNED", label: "Supplier returned" }, { value: "RETIRED", label: "Retired" }] }, { name: "reason", label: "Reason", type: "textarea", required: true }] }]} />
    </Suspense>
  );
}

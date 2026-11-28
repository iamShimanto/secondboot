import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";

export const metadata: Metadata = { title: "Notifications" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Notifications" endpoint="/admin/notification-templates" permission="marketing.read" columns={[{ key: "key", label: "Key" }, { key: "channel", label: "Channel" }, { key: "subject", label: "Subject" }, { key: "version", label: "Version" }]} />
    </Suspense>
  );
}

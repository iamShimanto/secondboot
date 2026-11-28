import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminListPage } from "@/components/templates";
import SettingsForm from "../_settings-form";

export const metadata: Metadata = { title: "Checkout" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminListPage title="Checkout" endpoint="/admin/settings" permission="settings.read" columns={[{ key: "key", label: "Setting" }, { key: "value", label: "Value" }, { key: "updatedAt", label: "Updated" }]} />
      <SettingsForm />
    </Suspense>  );
}

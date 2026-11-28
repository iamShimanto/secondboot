import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Integrations" };

export default async function Page({ params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Integrations"} endpoint={`/admin/integrations/${provider}`} permission={"integrations.read"} actions={[{ label: "Save settings", path: "/admin/integrations/{provider}", method: "PATCH", confirm: "Save these integration settings? Secrets are never stored in config.", fields: [{ name: "status", label: "Status", type: "select", required: true, options: [{ value: "ENABLED", label: "Enabled" }, { value: "DISABLED", label: "Disabled" }, { value: "TESTING", label: "Testing" }] }, { name: "config", label: "Config (JSON)", type: "json", help: "JSON object. Never put secrets here — use secretReference." }, { name: "secretReference", label: "Secret reference" }] }, { label: "Test connection", path: "/admin/integrations/{provider}/test", method: "POST", confirm: "Run a live connection test against this provider?" }]} />
    </Suspense>
  );
}

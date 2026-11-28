import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminDetailPage } from "@/components/templates";

export const metadata: Metadata = { title: "Integrations" };

export default async function Page({ params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminDetailPage title={"Integrations"} endpoint={`/admin/integrations/${provider}`} permission={"integrations.read"} actions={[]} />
    </Suspense>
  );
}

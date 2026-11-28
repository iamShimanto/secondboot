import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "Edit banner" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"Edit banner"} endpoint={`/admin/banners/${id}`} permission={"content.update"} backHref={"/admin/cms/banners"} fields={[{ name: "title", label: "Title", required: true }, { name: "imageKey", label: "Image key" }, { name: "linkUrl", label: "Link URL" }, { name: "position", label: "Position" }, { name: "startsAt", label: "Starts at (ISO datetime)" }, { name: "endsAt", label: "Ends at (ISO datetime)" }]} isEdit />
    </Suspense>  );
}

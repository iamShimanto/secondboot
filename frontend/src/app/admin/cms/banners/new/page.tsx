import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { AdminFormPage } from "@/components/templates";

export const metadata: Metadata = { title: "New New" };

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title="New New" endpoint="/admin/banners" permission="cms.read" backHref="/admin/cms/banners" fields={[{ name: "title", label: "Title", required: true }, { name: "imageKey", label: "Image key" }, { name: "linkUrl", label: "Link URL" }, { name: "position", label: "Position", help: "E.g. HOME_HERO." }, { name: "startsAt", label: "Starts at (ISO datetime)" }, { name: "endsAt", label: "Ends at (ISO datetime)" }]} />
    </Suspense>  );
}

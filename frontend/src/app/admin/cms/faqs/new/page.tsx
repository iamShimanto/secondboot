import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
export const metadata: Metadata = { title: "New FAQ" };

import { AdminFormPage } from "@/components/templates";

export default function Page() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>}>
      <AdminFormPage title={"New FAQ"} endpoint="/admin/faqs" permission={"content.create"} backHref={"/admin/cms/faqs"} fields={[{ name: "question", label: "Question", required: true }, { name: "answer", label: "Answer", type: "textarea", required: true }, { name: "category", label: "Category" }, { name: "sortOrder", label: "Sort order", type: "number" }, { name: "status", label: "Status", type: "select", options: [{ value: "DRAFT", label: "Draft" }, { value: "SCHEDULED", label: "Scheduled" }, { value: "PUBLISHED", label: "Published" }, { value: "ARCHIVED", label: "Archived" }] }]} />
    </Suspense>  );
}

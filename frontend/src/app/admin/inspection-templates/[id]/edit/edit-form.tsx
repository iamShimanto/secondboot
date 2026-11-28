"use client";

import { useGetOneQuery } from "@/services/api";
import { AdminFormPage } from "@/components/templates";
import { ErrorState, LoadingSkeleton } from "@/components/ui";
import { asObject, str } from "@/components/templates";
import type { ApiResponse } from "@/lib/types";

/** "Edit" for inspection templates creates a NEW VERSION via
 * POST /admin/inspection-templates — there is no PATCH by design
 * (templates are immutable once inspections reference them). */
export default function InspectionTemplateEditForm({ id }: { id: string }) {
  const q = useGetOneQuery({ path: `/admin/inspection-templates/${id}` });
  const tpl = asObject((q.data as ApiResponse<unknown> | undefined)?.data);
  if (q.isLoading) return <LoadingSkeleton rows={5} />;
  if (q.isError || !tpl)
    return <ErrorState message="This template could not be loaded." onRetry={() => q.refetch()} />;
  const items = Array.isArray(tpl.items) ? tpl.items : [];
  return (
    <AdminFormPage
      title={"Edit inspection template"}
      endpoint="/admin/inspection-templates"
      permission={"quality.create"}
      backHref={"/admin/inspection-templates"}
      notice="Templates are immutable by design — saving creates a NEW version of this template. The old version stays attached to existing inspections."
      initialValues={{
        categoryId: str(tpl.categoryId, ""),
        name: str(tpl.name, ""),
        status: str(tpl.status, ""),
        items: JSON.stringify(items, null, 2),
      }}
      fields={[
        { name: "categoryId", label: "Category ID", required: true },
        { name: "name", label: "Template name", required: true },
        { name: "status", label: "Status" },
        {
          name: "items",
          label: "Items (JSON)",
          type: "json",
          required: true,
          help: '[{\"key\": \"screen\", \"label\": \"Screen works\", \"type\": \"PASS_FAIL\", \"required\": true}]',
        },
      ]}
    />
  );
}

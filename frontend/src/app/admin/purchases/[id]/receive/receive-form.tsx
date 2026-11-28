"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useGetOneQuery, useMutateMutation } from "@/services/api";
import { Alert, Button, Input, LoadingSkeleton, Textarea, useToast, ErrorState } from "@/components/ui";
import { asObject, str } from "@/components/templates";
import type { ApiResponse } from "@/lib/types";

/** Real receipt form: POST /admin/purchase-orders/:id/receive needs
 * {version, warehouseId, lines:[{purchaseOrderLineId, quantity, ...}]}.
 * Lines are prefilled from the order (remaining quantity per line); the
 * operator edits the JSON when receiving a partial quantity. */
export default function ReceiveForm({ id }: { id: string }) {
  const q = useGetOneQuery({ path: `/admin/purchase-orders/${id}` });
  const po = asObject((q.data as ApiResponse<unknown> | undefined)?.data);
  const [mutate, mut] = useMutateMutation();
  const toast = useToast();
  const router = useRouter();
  const [warehouseId, setWarehouseId] = useState("");
  const [lines, setLines] = useState("");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (po && !ready) {
      setWarehouseId(str(po.warehouseId, ""));
      const ls = Array.isArray(po.lines) ? (po.lines as Record<string, unknown>[]) : [];
      setLines(
        JSON.stringify(
          ls.map((l) => ({
            purchaseOrderLineId: l.id,
            quantity: Math.max(1, Number(l.orderedQty ?? 1) - Number(l.receivedQty ?? 0)),
          })),
          null,
          2,
        ),
      );
      setReady(true);
    }
  }, [po, ready]);
  if (q.isLoading) return <LoadingSkeleton rows={5} />;
  if (q.isError || !po)
    return <ErrorState message="This purchase order could not be loaded." onRetry={() => q.refetch()} />;
  return (
    <div>
      <h1>Receive purchase order</h1>
      <p style={{ color: "var(--secondary)", fontSize: 14 }}>
        Order {str(po.number)} · status {str(po.status)} · version {str(po.version)} — stock is created
        atomically on receipt.
      </p>
      {error ? (
        <div role="alert">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}
      <form
        style={{ maxWidth: 640 }}
        onSubmit={async (e) => {
          e.preventDefault();
          let parsed: unknown;
          try {
            parsed = JSON.parse(lines);
          } catch {
            setError("Lines is not valid JSON.");
            return;
          }
          try {
            await mutate({
              path: `/admin/purchase-orders/${id}/receive`,
              method: "POST",
              body: { version: Number(po.version), warehouseId, lines: parsed },
            }).unwrap();
            toast("Receipt recorded", "success");
            router.push(`/admin/purchases/${id}`);
          } catch (err) {
            setError(
              (err as { data?: { error?: { message?: string } } })?.data?.error?.message ??
                "Receipt failed. Check the lines and try again.",
            );
          }
        }}
      >
        <Input label="Warehouse ID" required value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} />
        <Textarea
          label="Receipt lines (JSON)"
          required
          help="One entry per received line: purchaseOrderLineId + quantity. Add batchCode / identifiers per line when the goods carry them."
          value={lines}
          onChange={(e) => setLines(e.target.value)}
        />
        <div style={{ display: "flex", gap: 12 }}>
          <Button type="submit" disabled={mut.isLoading || !ready}>
            {mut.isLoading ? "Receiving…" : "Record receipt"}
          </Button>
          <a href={`/admin/purchases/${id}`}>
            <Button type="button" variant="secondary">
              Cancel
            </Button>
          </a>
        </div>
      </form>
    </div>
  );
}

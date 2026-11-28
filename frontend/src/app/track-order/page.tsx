"use client";

import { useState } from "react";
import { useGetListQuery } from "@/services/api";
import { Alert, Breadcrumb, Button, EmptyState, ErrorState, Input, LoadingSkeleton, StatusBadge } from "@/components/ui";
import { asObject, str } from "@/components/templates";
import { formatDhakaDate } from "@/lib/format";

export default function Page() {
  const [number, setNumber] = useState("");
  const [token, setToken] = useState("");
  const [submitted, setSubmitted] = useState<{ number: string; token: string } | null>(null);
  const q = useGetListQuery({ path: "/orders/guest/track", params: submitted ? { number: submitted.number, token: submitted.token } : {} }, { skip: !submitted });
  const data = asObject((q.data as { data?: unknown } | undefined)?.data);
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48, maxWidth: 720 }}>
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Track order" }]} />
      <h1>Track your order</h1>
      <p>Enter your order number and the tracking token from your order confirmation. Guest lookup needs both — an order number alone is not enough.</p>
      <form onSubmit={(e) => { e.preventDefault(); setSubmitted({ number: number.trim(), token: token.trim() }); }} style={{ maxWidth: 520 }}>
        <Input label="Order number" required value={number} onChange={(e) => setNumber(e.target.value)} />
        <Input label="Tracking token" required value={token} onChange={(e) => setToken(e.target.value)} help="From your order confirmation message. Keep it private — it grants access to this order." />
        <Button type="submit">Track order</Button>
      </form>
      {submitted ? (q.isLoading ? <LoadingSkeleton rows={4} /> : q.isError ? <ErrorState message="We could not verify this order. Check the order number and tracking token and try again." onRetry={() => q.refetch()} /> : !data ? <EmptyState title="Order not found" body="No order matches that number and token combination." /> : (
        <div style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 20, marginTop: 24 }}>
          <p>Order: <strong>{str(data.number ?? data.id)}</strong></p>
          <p>Status: <StatusBadge status={str(data.status)} /> · Payment: <StatusBadge status={str(data.paymentStatus ?? "unknown")} /></p>
          {data.trackingRef ? <p>Tracking: <strong>{str(data.trackingRef)}</strong></p> : null}
          {data.createdAt ? <p>Placed: {formatDhakaDate(str(data.createdAt, ""))}</p> : null}
          {Array.isArray(data.timeline) ? (<ol>{(data.timeline as { label: string; at?: string }[]).map((t, i) => (<li key={i}>{t.label}{t.at ? ` — ${formatDhakaDate(t.at)}` : ""}</li>))}</ol>) : null}
        </div>
      )) : null}
      <Alert tone="info">Never share your tracking token publicly — it grants access to this order.</Alert>
    </div>
  );
}

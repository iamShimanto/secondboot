"use client";

import { useState } from "react";
import { useGetListQuery } from "@/services/api";
import { Breadcrumb, Button, EmptyState, ErrorState, Input, LoadingSkeleton, StatusBadge } from "@/components/ui";
import { asObject, str } from "@/components/templates";
import { formatDhakaDate, maskIdentifier } from "@/lib/format";

export default function Page() {
  const [serial, setSerial] = useState("");
  const [submitted, setSubmitted] = useState("");
  const q = useGetListQuery({ path: "/warranty/lookup", params: { serial: submitted } }, { skip: !submitted });
  const data = asObject((q.data as { data?: unknown } | undefined)?.data);
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48, maxWidth: 720 }}>
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Warranty lookup" }]} />
      <h1>Warranty lookup</h1>
      <p>Check the warranty status of a device using its serial number. Full serials are never displayed back to you — only a masked reference.</p>
      <form onSubmit={(e) => { e.preventDefault(); setSubmitted(serial.trim()); }} style={{ maxWidth: 520 }}>
        <Input label="Serial number" required value={serial} onChange={(e) => setSerial(e.target.value)} help="Found on the device or your invoice." />
        <Button type="submit">Check warranty</Button>
      </form>
      {submitted ? (q.isLoading ? <LoadingSkeleton rows={3} /> : q.isError ? <ErrorState message="Warranty could not be checked right now." onRetry={() => q.refetch()} /> : !data ? <EmptyState title="No warranty found" body="No entitlement matches that serial. Check the serial and try again." /> : (
        <div style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 20, marginTop: 24 }}>
          <p>Device: {maskIdentifier(str(data.serial ?? submitted))}</p>
          <p>Status: <StatusBadge status={str(data.status)} /></p>
          {data.endAt ? <p>Warranty until: {formatDhakaDate(str(data.endAt, ""))}</p> : null}
          {data.coverage ? <p>Coverage: {str(data.coverage)}</p> : null}
        </div>
      )) : null}
    </div>
  );
}

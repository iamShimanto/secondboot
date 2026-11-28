"use client";

import { useState } from "react";
import Link from "next/link";
import { useGetListQuery } from "@/services/api";
import { Breadcrumb, Button, EmptyState, ErrorState, Input, LoadingSkeleton } from "@/components/ui";
import { asArray, str } from "@/components/templates";

export default function Page() {
  const [source, setSource] = useState("");
  const [submitted, setSubmitted] = useState("");
  const q = useGetListQuery({ path: "/catalog/compatibility", params: { source: submitted } }, { skip: !submitted });
  const items = asArray((q.data as { data?: unknown } | undefined)?.data);
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Compatibility" }]} />
      <h1>Compatibility checker</h1>
      <p>Enter a product slug (for example a laptop model) to see verified compatible accessories and parts.</p>
      <form onSubmit={(e) => { e.preventDefault(); setSubmitted(source.trim()); }} style={{ display: "flex", gap: 8, maxWidth: 560 }}>
        <Input label="Source product slug" required value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. thinkpad-t480" />
        <Button type="submit">Check</Button>
      </form>
      {submitted ? (q.isLoading ? <LoadingSkeleton rows={4} /> : q.isError ? <ErrorState message="Compatibility data could not be loaded." onRetry={() => q.refetch()} /> : items.length === 0 ? <EmptyState title="No verified matches" body="No compatibility records are published for this device yet." /> : (
        <ul style={{ marginTop: 24 }}>{items.map((it) => (<li key={str(it.id)}><Link href={`/products/${str(it.targetSlug ?? it.slug)}`}>{str(it.targetName ?? it.name)}</Link> — {str(it.relation)} {it.evidence ? `(evidence: ${str(it.evidence)})` : ""}</li>))}</ul>
      )) : null}
    </div>
  );
}

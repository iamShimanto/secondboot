"use client";

import Link from "next/link";
import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "@/store";
import { clearCompare, toggleCompare } from "@/store";
import { useGetListQuery } from "@/services/api";
import {
  Alert,
  Breadcrumb,
  Button,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from "@/components/ui";
import { asArray, str } from "@/components/templates";
import { normalizeProduct } from "@/lib/types";
import { formatBDT } from "@/lib/format";

export default function ComparePage() {
  const compare = useSelector((s: RootState) => s.compare);
  const dispatch = useDispatch();
  const slugs = compare.map((c) => c.slug).join(",");
  const query = useGetListQuery(
    { path: "/catalog/products", params: { slugs, limit: 4 } },
    { skip: compare.length === 0 },
  );
  const items = asArray((query.data as { data?: unknown } | undefined)?.data).map((i) =>
    normalizeProduct(i) as unknown as Record<string, unknown>,
  );
  const bySlug = new Map(items.map((i) => [str(i.slug), i]));
  const rows: { label: string; get: (it: Record<string, unknown>) => string }[] = [
    { label: "Price", get: (it) => formatBDT(Number(it.priceMinor ?? 0)) },
    { label: "Condition", get: (it) => str(it.conditionLabel ?? it.condition) },
    { label: "Brand", get: (it) => str(it.brandName ?? (it.brand as Record<string, unknown>)?.name) },
    { label: "Category", get: (it) => str(it.categoryName ?? (it.category as Record<string, unknown>)?.title) },
    { label: "Warranty", get: (it) => str(it.warrantySummary ?? (it.warrantyMonths ? `${it.warrantyMonths} months` : null)) },
    { label: "Availability", get: (it) => str(it.availability ?? it.status) },
  ];
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Compare" }]} />
      <h1>Compare devices</h1>
      <p style={{ color: "var(--secondary)" }}>
        Compare up to 4 devices from the same category. Missing values are
        shown as “—” and mean the information was not published for that
        device.
      </p>
      {compare.length === 0 ? (
        <EmptyState
          title="Nothing to compare yet"
          body="Add devices from product pages using the Compare button."
          action={<a href="/products"><Button>Browse products</Button></a>}
        />
      ) : (
        <>
          <div style={{ display: "flex", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
            {compare.map((c) => (
              <span key={c.slug} style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, padding: "8px 12px" }}>
                {c.name}{" "}
                <button
                  aria-label={`Remove ${c.name} from compare`}
                  onClick={() => dispatch(toggleCompare(c))}
                  style={{ background: "none", border: "none", fontWeight: 700 }}
                >
                  ✕
                </button>
              </span>
            ))}
            <Button variant="ghost" onClick={() => dispatch(clearCompare())}>
              Clear all
            </Button>
          </div>
          {query.isLoading ? (
            <LoadingSkeleton rows={5} />
          ) : query.isError ? (
            <ErrorState message="Comparison data could not be loaded." onRetry={() => query.refetch()} />
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", background: "var(--card)" }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ textAlign: "left", padding: 12 }}>Attribute</th>
                    {compare.map((c) => (
                      <th key={c.slug} scope="col" style={{ textAlign: "left", padding: 12 }}>
                        <Link href={`/products/${c.slug}`}>{c.name}</Link>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label}>
                      <th scope="row" style={{ textAlign: "left", padding: 12, fontWeight: 600 }}>{r.label}</th>
                      {compare.map((c) => {
                        const it = bySlug.get(c.slug);
                        return (
                          <td key={c.slug} style={{ padding: 12 }}>
                            {it ? r.get(it) : "—"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  <tr>
                    <th scope="row" style={{ textAlign: "left", padding: 12 }}>Specifications</th>
                    {compare.map((c) => {
                      const it = bySlug.get(c.slug);
                      const attrs = it?.attributes as { key: string; label: string; value: unknown }[] | undefined;
                      return (
                        <td key={c.slug} style={{ padding: 12 }}>
                          {attrs && attrs.length > 0 ? (
                            <ul style={{ margin: 0, paddingLeft: 18 }}>
                              {attrs.slice(0, 12).map((a) => (
                                <li key={a.key}>
                                  {a.label}: {Array.isArray(a.value) ? a.value.join(", ") : String(a.value ?? "—")}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            "—"
                          )}
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {compare.length > 1 && new Set(compare.map((c) => c.categorySlug)).size > 1 ? (
            <Alert tone="warning">
              You are comparing devices from different categories — some
              attributes may not line up.
            </Alert>
          ) : null}
        </>
      )}
    </div>
  );
}

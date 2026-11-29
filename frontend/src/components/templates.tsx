"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useGetListQuery, useGetOneQuery, useMutateMutation } from "@/services/api";
import {
  Alert,
  Breadcrumb,
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  Input,
  LoadingSkeleton,
  Modal,
  Pagination,
  Select,
  StatusBadge,
  Tabs,
  Textarea,
  useToast,
} from "@/components/ui";
import { formatBDT, formatDhakaDate } from "@/lib/format";
import type { ApiResponse } from "@/lib/types";

export function hrefFrom(pattern: string, item: Record<string, unknown>): string {
  // Both placeholder spellings are accepted: `{id}` (the template contract)
  // and `${id}` (easy to write by accident in a quoted string, where it is
  // NOT a JS template literal — leaving the `$` in the URL used to send
  // requests to /admin/.../$<uuid>/..., which the API answered with a 500).
  let out = pattern
    .replace(/\$\{id\}/g, str(item.id))
    .replace(/\$\{slug\}/g, str(item.slug))
    .replace(/\$\{provider\}/g, str(item.provider))
    .replace(/\$\{number\}/g, str(item.number ?? item.id))
    .replace("{id}", str(item.id))
    .replace("{slug}", str(item.slug))
    .replace("{provider}", str(item.provider))
    .replace("{number}", str(item.number ?? item.id));
  // Any other {field} placeholder is filled from the record (e.g. {jobName}
  // on the job detail page's Retry action); unknown keys stay untouched.
  out = out.replace(/\{([a-zA-Z0-9_]+)\}/g, (m, k: string) =>
    item[k] !== undefined && item[k] !== null ? String(item[k]) : m,
  );
  return out;
}

export function asArray(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    if (Array.isArray(d.items)) return d.items as Record<string, unknown>[];
    if (Array.isArray(d.results)) return d.results as Record<string, unknown>[];
  }
  return [];
}

export function asObject(data: unknown): Record<string, unknown> | null {
  if (data && typeof data === "object" && !Array.isArray(data))
    return data as Record<string, unknown>;
  return null;
}

export function str(v: unknown, fallback = "—"): string {
  if (v === null || v === undefined || v === "") return fallback;
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.name === "string") return o.name;
    if (typeof o.title === "string") return o.title;
    return fallback;
  }
  return String(v);
}

export function useListState(path: string, defaultLimit = 20) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
  const search = searchParams.get("search") ?? "";
  const sort = searchParams.get("sort") ?? "";
  const filters: Record<string, string> = {};
  searchParams.forEach((v, k) => {
    if (!["page", "search", "sort"].includes(k)) filters[k] = v;
  });
  const setParams = (next: Record<string, string | undefined>) => {
    const p = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    router.push(`${pathname}?${p.toString()}`);
  };
  const query = useGetListQuery({ path, page, limit: defaultLimit, search, sort, filters });
  const items = asArray((query.data as ApiResponse<unknown[]> | undefined)?.data);
  const total = (query.data as ApiResponse<unknown[]> | undefined)?.meta?.total ?? items.length;
  const totalPages = Math.max(1, Math.ceil(total / defaultLimit));
  return { query, items, total, totalPages, page, search, sort, filters, setParams };
}

export function ListToolbar({
  search,
  sort,
  sortOptions,
  onSearch,
  onSort,
  onReset,
  newHref,
  newLabel,
}: {
  search: string;
  sort: string;
  sortOptions?: { value: string; label: string }[];
  onSearch: (v: string) => void;
  onSort: (v: string) => void;
  onReset: () => void;
  newHref?: string;
  newLabel?: string;
}) {
  const [q, setQ] = useState(search);
  useEffect(() => setQ(search), [search]);
  return (
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16, alignItems: "flex-end" }}>
      <form
        style={{ display: "flex", gap: 8, flex: 1, minWidth: 220 }}
        onSubmit={(e) => {
          e.preventDefault();
          onSearch(q);
        }}
      >
        <label className="sr-only" htmlFor="list-search">
          Search
        </label>
        <input
          id="list-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search…"
          // A text input's automatic minimum size is its intrinsic width
          // (default size=20 ≈ 260px at 16px font), so as a flex item it
          // refused to shrink: input + 95px Search button needed 363px in a
          // 326px toolbar at 390px viewport, pushing the button 5px past the
          // viewport edge (live BUG-3: /account/orders scrollWidth 395).
          // minWidth: 0 lets it shrink to the space left by the button.
          // The table itself was innocent — it scrolls inside .tableWrap.
          style={{ flex: 1, minWidth: 0, minHeight: 44, padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--elevated)" }}
        />
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      {sortOptions ? (
        <Select
          label="Sort"
          value={sort}
          onChange={(e) => onSort(e.target.value)}
          options={sortOptions}
        />
      ) : null}
      <Button variant="ghost" onClick={onReset}>
        Reset filters
      </Button>
      {newHref ? (
        <a href={newHref}>
          <Button>{newLabel ?? "New"}</Button>
        </a>
      ) : null}
    </div>
  );
}

/* ---------------- Public list ---------------- */
export type PublicRenderKind = "tile" | "article" | "faq" | "card";

export function PublicList({
  title,
  intro,
  endpoint,
  emptyTitle,
  emptyBody,
  renderKind = "tile",
  itemHref,
  sortOptions,
}: {
  title: string;
  intro?: string;
  endpoint: string;
  emptyTitle: string;
  emptyBody: string;
  /** Serializable renderer — no function props cross the server/client boundary. */
  renderKind?: PublicRenderKind;
  /** Link pattern for item cards, e.g. "/blog/{slug}". */
  itemHref?: string;
  sortOptions?: { value: string; label: string }[];
}) {
  const { query, items, totalPages, page, search, sort, setParams } = useListState(endpoint, 24);
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: title }]} />
      <h1>{title}</h1>
      {intro ? <p style={{ color: "var(--secondary)" }}>{intro}</p> : null}
      <ListToolbar
        search={search}
        sort={sort}
        sortOptions={
          sortOptions ?? [
            { value: "", label: "Relevance" },
            { value: "price-asc", label: "Price: low to high" },
            { value: "price-desc", label: "Price: high to low" },
            { value: "newest", label: "Newest" },
          ]
        }
        onSearch={(v) => setParams({ search: v, page: "1" })}
        onSort={(v) => setParams({ sort: v, page: "1" })}
        onReset={() => setParams({ search: undefined, sort: undefined, page: "1" })}
      />
      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState
          message="We could not load this list right now. The catalogue service may be unavailable."
          onRetry={() => query.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState title={emptyTitle} body={emptyBody} />
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
              gap: 16,
            }}
          >
            {items.map((it, i) => (
              <PublicListItem key={str(it.slug ?? it.id ?? i)} item={it} kind={renderKind} itemHref={itemHref} />
            ))}
          </div>
          <Pagination page={page} totalPages={totalPages} onPage={(p) => setParams({ page: String(p) })} />
        </>
      )}
    </div>
  );
}

function PublicListItem({
  item,
  kind,
  itemHref,
}: {
  item: Record<string, unknown>;
  kind: PublicRenderKind;
  itemHref?: string;
}) {
  const cardStyle = {
    background: "var(--card)",
    border: "1px solid var(--border)",
    borderRadius: 12,
    padding: 20,
    color: "var(--text)",
    display: "block",
  } as const;
  const heading = str(item.title ?? item.name ?? item.question ?? "");
  const body = str(item.description ?? item.excerpt ?? item.answer ?? "", "");
  const count =
    typeof item.productCount === "number"
      ? `${item.productCount} items`
      : typeof item.modelCount === "number"
        ? `${item.modelCount} models`
        : "";
  if (kind === "faq") {
    return (
      <article style={cardStyle}>
        <h2 style={{ fontSize: 17 }}>{heading}</h2>
        {body ? <p>{body}</p> : null}
      </article>
    );
  }
  const href = itemHref ? hrefFrom(itemHref, item) : undefined;
  const inner = (
    <>
      <span style={{ fontWeight: 700, fontSize: 17, display: "block" }}>{heading}</span>
      {body ? (
        <span style={{ fontSize: 14, color: "var(--secondary)", display: "block", marginTop: 6 }}>{body}</span>
      ) : null}
      {count ? <span style={{ fontSize: 13, color: "var(--secondary)" }}>{count}</span> : null}
    </>
  );
  return href ? (
    <a href={href} style={cardStyle}>
      {inner}
    </a>
  ) : (
    <div style={cardStyle}>{inner}</div>
  );
}

/* ---------------- Public detail ---------------- */
export type PublicDetailKind = "generic" | "article" | "help" | "collection";

export function PublicDetail({
  title,
  endpoint,
  detailKind = "generic",
}: {
  title: string;
  endpoint: string;
  detailKind?: PublicDetailKind;
}) {
  const query = useGetOneQuery({ path: endpoint });
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: title }]} />
      {query.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : query.isError ? (
        <ErrorState
          message="We could not load this page right now."
          onRetry={() => query.refetch()}
        />
      ) : (() => {
        const item = asObject((query.data as ApiResponse<unknown> | undefined)?.data);
        if (!item)
          return (
            <EmptyState
              title="Not found"
              body="This page may have been removed or the link is incorrect."
              action={
                <a href="/">
                  <Button>Back to home</Button>
                </a>
              }
            />
          );
        const body = item.bodyHtml ?? item.content;
        return (
          <>
            <h1>{str(item.title ?? item.name, title)}</h1>
            {detailKind === "article" ? (
              <article>
                {item.excerpt ? <p style={{ color: "var(--secondary)" }}>{str(item.excerpt)}</p> : null}
                {typeof body === "string" && body ? (
                  <div dangerouslySetInnerHTML={{ __html: body }} />
                ) : (
                  <p>This article has no published body yet.</p>
                )}
              </article>
            ) : detailKind === "help" ? (
              <div>
                {item.answer ? <p>{str(item.answer)}</p> : item.body ? <p>{str(item.body)}</p> : <p>This help article has no published body yet.</p>}
              </div>
            ) : detailKind === "collection" ? (
              <div>
                {item.description ? <p>{str(item.description)}</p> : null}
                {Array.isArray(item.items) ? (
                  <ul>
                    {(item.items as { slug?: string; name?: string; title?: string }[]).map((x, i) => (
                      <li key={i}>
                        <a href={`/products/${str(x.slug)}`}>{str(x.name ?? x.title)}</a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Items in this collection will be listed here once the API returns them.</p>
                )}
              </div>
            ) : (
              <div>
                {item.description ? <p>{str(item.description)}</p> : null}
                {typeof body === "string" && body ? (
                  <div dangerouslySetInnerHTML={{ __html: body }} />
                ) : null}
              </div>
            )}
          </>
        );
      })()}
    </div>
  );
}

/* ---------------- Content page ---------------- */
export function ContentPage({ slug, fallbackTitle, fallbackBody }: { slug: string; fallbackTitle: string; fallbackBody: string }) {
  const query = useGetOneQuery({ path: `/content/pages/${slug}` });
  const item = asObject((query.data as ApiResponse<unknown> | undefined)?.data);
  const body = item?.bodyHtml ?? item?.content;
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48, maxWidth: 860 }}>
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: fallbackTitle }]} />
      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <>
          <Alert tone="warning">
            The published version of this page could not be loaded from the
            content service. Showing the last approved policy text below.
          </Alert>
          <h1>{fallbackTitle}</h1>
          <p>{fallbackBody}</p>
        </>
      ) : (
        <>
          <h1>{str(item?.title, fallbackTitle)}</h1>
          {item?.updatedAt ? (
            <p style={{ color: "var(--secondary)", fontSize: 14 }}>
              Last updated {formatDhakaDate(str(item.updatedAt, ""))}
            </p>
          ) : null}
          {typeof body === "string" && body ? (
            <div dangerouslySetInnerHTML={{ __html: body }} />
          ) : (
            <p>{fallbackBody}</p>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------- Account page ---------------- */
export function AccountPage({
  title,
  endpoint,
  intro,
  columns,
  detailHref,
  newHref,
  children,
}: {
  title: string;
  endpoint?: string;
  intro?: string;
  columns?: { key: string; label: string }[];
  detailHref?: string;
  newHref?: string;
  children?: ReactNode;
}) {
  const inner = endpoint ? <AccountList endpoint={endpoint} columns={columns} detailHref={detailHref} /> : null;
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Account", href: "/account" }, { label: title }]} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ marginBottom: 8 }}>{title}</h1>
        {newHref ? (
          <a href={newHref}>
            <Button>New</Button>
          </a>
        ) : null}
      </div>
      {intro ? <p style={{ color: "var(--secondary)" }}>{intro}</p> : null}
      {children}
      {inner}
    </div>
  );
}

function AccountList({
  endpoint,
  columns,
  detailHref,
}: {
  endpoint: string;
  columns?: { key: string; label: string }[];
  detailHref?: string;
}) {
  const { query, items, totalPages, page, search, sort, setParams } = useListState(endpoint);
  const cols =
    columns ??
    [
      { key: "ref", label: "Reference" },
      { key: "status", label: "Status" },
      { key: "date", label: "Date" },
    ];
  const rows = useMemo(
    () =>
      items.map((it) => {
        const row: Record<string, ReactNode> = {};
        for (const c of cols) {
          const v = it[c.key] ?? it.number ?? it.title ?? it.name ?? it.id;
          if (c.key === "status") row[c.key] = <StatusBadge status={str(v)} />;
          else if (c.key === "date") row[c.key] = formatDhakaDate(str(it.createdAt ?? it.date, ""));
          else if (c.key === "total" || c.key === "amount")
            row[c.key] = formatBDT(Number(v ?? 0));
          else if (detailHref && c.key === cols[0]?.key)
            row[c.key] = <a href={hrefFrom(detailHref, it)}>{str(v)}</a>;
          else row[c.key] = str(v);
        }
        return row;
      }),
    [items, cols, detailHref],
  );
  if (query.isLoading) return <LoadingSkeleton rows={4} />;
  if (query.isError)
    return (
      <ErrorState
        message="We could not load your records. Please sign in again if this persists."
        onRetry={() => query.refetch()}
      />
    );
  return (
    <>
      <ListToolbar
        search={search}
        sort={sort}
        sortOptions={[
          { value: "", label: "Newest first" },
          { value: "oldest", label: "Oldest first" },
        ]}
        onSearch={(v) => setParams({ search: v, page: "1" })}
        onSort={(v) => setParams({ sort: v, page: "1" })}
        onReset={() => setParams({ search: undefined, sort: undefined, page: "1" })}
      />
      <DataTable
        columns={cols}
        rows={rows}
        emptyTitle="Nothing here yet"
        emptyBody="When you have records in this section they will appear here."
      />
      <Pagination page={page} totalPages={totalPages} onPage={(p) => setParams({ page: String(p) })} />
    </>
  );
}

/* ---------------- Admin list ---------------- */
export const ADMIN_SORTS = [
  { value: "", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name-asc", label: "Name A–Z" },
];

export function AdminListPage({
  title,
  endpoint,
  columns,
  newHref,
  detailHref,
  permission,
}: {
  title: string;
  endpoint: string;
  columns: { key: string; label: string }[];
  newHref?: string;
  detailHref?: string;
  permission: string;
}) {
  const { query, items, total, totalPages, page, search, sort, setParams } =
    useListState(endpoint);
  const rows = useMemo(
    () =>
      items.map((it) => {
        const row: Record<string, ReactNode> = {};
        for (const c of columns) {
          const v = it[c.key];
          if (c.key === "status") row[c.key] = <StatusBadge status={str(v)} />;
          else if (c.key.toLowerCase().includes("minor") || c.key === "receivedCost" || c.key === "unitCost")
            row[c.key] = formatBDT(Number(v ?? 0));
          else if (c.key === "createdAt" || c.key === "updatedAt")
            row[c.key] = formatDhakaDate(str(v, ""));
          else if (detailHref && c.key === columns[0]?.key)
            row[c.key] = <a href={hrefFrom(detailHref, it)}>{str(v ?? it.id)}</a>;
          else row[c.key] = str(v);
        }
        return row;
      }),
    [items, columns, detailHref],
  );
  return (
    <div>
      <Breadcrumb items={[{ label: "Admin", href: "/admin" }, { label: title }]} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ marginBottom: 8 }}>{title}</h1>
        {newHref ? (
          <a href={newHref}>
            <Button>New</Button>
          </a>
        ) : null}
      </div>
      <p style={{ color: "var(--secondary)", fontSize: 14 }}>
        Requires permission <code>{permission}</code>. {total} record{total === 1 ? "" : "s"}.
      </p>
      <ListToolbar
        search={search}
        sort={sort}
        sortOptions={ADMIN_SORTS}
        onSearch={(v) => setParams({ search: v, page: "1" })}
        onSort={(v) => setParams({ sort: v, page: "1" })}
        onReset={() => setParams({ search: undefined, sort: undefined, page: "1" })}
      />
      {query.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : query.isError ? (
        <ErrorState
          message="The admin API did not return this list. Check that the backend is running and your session has the required permission."
          onRetry={() => query.refetch()}
        />
      ) : (
        <>
          <DataTable columns={columns} rows={rows} />
          <Pagination page={page} totalPages={totalPages} onPage={(p) => setParams({ page: String(p) })} />
        </>
      )}
    </div>
  );
}

/** One field of an admin form (AdminFormPage) or of an action's inline form
 * (AdminAction.fields). `nullable` means a blank value is sent as `null`
 * instead of being omitted — for backend fields declared `.nullable()`.
 * `json` fields hold a JSON value (object/array) as editable text; `stringArray`
 * fields are comma-separated in the UI and sent as a string array. */
export interface AdminFormField {
  name: string;
  label: string;
  type?: "text" | "number" | "textarea" | "select" | "json" | "boolean" | "password" | "stringArray";
  options?: { value: string; label: string }[];
  required?: boolean;
  nullable?: boolean;
  help?: string;
  /** Pre-filled value for create forms (e.g. a JSON example). */
  defaultValue?: string;
}

/** Serialise one loaded record value into the string a form field holds. */
export function fieldValueToString(raw: unknown, type?: AdminFormField["type"]): string {
  if (raw === null || raw === undefined) return "";
  if (type === "json") return typeof raw === "string" ? raw : JSON.stringify(raw, null, 2);
  if (type === "stringArray") return Array.isArray(raw) ? (raw as unknown[]).join(", ") : String(raw);
  if (type === "boolean") return raw === true ? "true" : raw === false ? "false" : String(raw);
  if (typeof raw === "object") return JSON.stringify(raw);
  return String(raw);
}

/** Parse one form-field string back into the value the API expects.
 * Returns `{ skip: true }` when the field is blank and optional (omit it —
 * sending "" 422s on uuid/enum/number fields), `{ value: null }` when blank
 * and nullable, or `{ value }` otherwise. Throws on invalid JSON/number. */
export function fieldValueFromString(
  f: AdminFormField,
  raw: string | undefined,
): { skip?: boolean; value?: unknown } {
  const v = raw ?? "";
  if (v.trim() === "") {
    if (f.required) return { value: "" }; // caught by validate() before submit
    return f.nullable ? { value: null } : { skip: true };
  }
  switch (f.type) {
    case "number": {
      const n = Number(v);
      if (Number.isNaN(n)) throw new Error(`${f.label} must be a number.`);
      return { value: n };
    }
    case "boolean":
      return { value: v === "true" };
    case "json": {
      try {
        return { value: JSON.parse(v) };
      } catch {
        throw new Error(`${f.label} is not valid JSON.`);
      }
    }
    case "stringArray":
      return { value: v.split(",").map((s) => s.trim()).filter(Boolean) };
    default:
      return { value: v };
  }
}

export interface AdminAction {
  label: string;
  path: string;
  method?: "POST" | "PATCH" | "DELETE";
  confirm?: string;
  reason?: boolean;
  danger?: boolean;
  /** Extra payload the action needs beyond {reason, version} — rendered as a
   * real form inside the confirm modal (an action needing more payload must
   * never silently send only {reason, version}). */
  fields?: AdminFormField[];
  /** Static extra payload merged into the action body. */
  body?: Record<string, unknown>;
}

/* ---------------- Admin detail ---------------- */
export function AdminDetailPage({
  title,
  endpoint,
  permission,
  actions,
  editHref,
  recordKey,
  children,
}: {
  title: string;
  endpoint: string;
  permission: string;
  actions?: AdminAction[];
  editHref?: string;
  // Some GETs nest the record under a key (the inspection review endpoint
  // returns { inspection, summary, latestApproval, canApprove }). Without
  // this, hrefFrom({id}) resolves to "—" and every action POSTs to
  // /admin/.../—/... (400), and the overview shows the wrapper's keys.
  recordKey?: string;
  children?: (item: Record<string, unknown>) => ReactNode;
}) {
  const query = useGetOneQuery({ path: endpoint });
  const [mutate, mut] = useMutateMutation();
  const toast = useToast();
  const [confirm, setConfirm] = useState<AdminAction | null>(null);
  const [reason, setReason] = useState("");
  const [actionValues, setActionValues] = useState<Record<string, string>>({});
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});
  const raw = asObject((query.data as ApiResponse<unknown> | undefined)?.data);
  const item = recordKey && raw ? asObject(raw[recordKey] ?? raw) : raw;
  const [tab, setTab] = useState("overview");
  return (
    <div>
      <Breadcrumb items={[{ label: "Admin", href: "/admin" }, { label: title }]} />
      <h1>{title}</h1>
      <p style={{ color: "var(--secondary)", fontSize: 14 }}>
        Requires permission <code>{permission}</code>.
      </p>
      {query.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : query.isError ? (
        <ErrorState
          message="This record could not be loaded. It may not exist, or your session may lack permission (the API returns 404 for hidden records)."
          onRetry={() => query.refetch()}
        />
      ) : item ? (
        <>
          <Tabs
            tabs={[
              { id: "overview", label: "Overview" },
              { id: "related", label: "Related records" },
              { id: "audit", label: "Audit history" },
            ]}
            active={tab}
            onChange={setTab}
          />
          {tab === "overview" ? (
            <>
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
                <span>
                  Status: <StatusBadge status={str(item.status, "unknown")} />
                </span>
                {item.version !== undefined ? <span>Version: {str(item.version)}</span> : null}
                {item.createdAt ? <span>Created: {formatDhakaDate(str(item.createdAt, ""))}</span> : null}
                {item.updatedAt ? <span>Updated: {formatDhakaDate(str(item.updatedAt, ""))}</span> : null}
              </div>
              <div
                style={{
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 12,
                  padding: 20,
                  marginBottom: 20,
                }}
              >
                <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12, margin: 0 }}>
                  {Object.entries(item)
                    .filter(([k, v]) => !["id", "createdAt", "updatedAt"].includes(k) && v !== null && typeof v !== "object")
                    .slice(0, 24)
                    .map(([k, v]) => (
                      <div key={k}>
                        <dt style={{ fontSize: 13, color: "var(--secondary)" }}>{k}</dt>
                        <dd style={{ margin: 0, fontWeight: 600 }}>
                          {k.toLowerCase().includes("price") || k.toLowerCase().includes("amount") || k.toLowerCase().includes("total")
                            ? formatBDT(Number(v ?? 0))
                            : str(v)}
                        </dd>
                      </div>
                    ))}
                </dl>
              </div>
              {children ? children(item) : null}
              {actions && actions.length > 0 ? (
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                  {editHref ? (
                    <a href={editHref}>
                      <Button variant="secondary">Edit</Button>
                    </a>
                  ) : null}
                  {actions.map((a) => (
                    <Button
                      key={a.label}
                      variant={a.danger ? "danger" : "secondary"}
                      disabled={mut.isLoading}
                      onClick={() => {
                        setActionValues({});
                        setActionErrors({});
                        // Only open the confirm modal when the action needs input.
                        // A plain action runs immediately — opening the modal as
                        // well leaves a stale "Confirm action" dialog behind, and
                        // clicking Confirm then runs the action a SECOND time
                        // (409 on any state transition, e.g. Start inspection).
                        if (!a.confirm && !a.reason && !(a.fields && a.fields.length > 0)) void runAction(a);
                        else setConfirm(a);
                      }}
                    >
                      {a.label}
                    </Button>
                  ))}
                </div>
              ) : editHref ? (
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                  <a href={editHref}>
                    <Button variant="secondary">Edit</Button>
                  </a>
                </div>
              ) : null}
              {mut.isError ? (
                <Alert tone="error" >
                  {(mut.error as { data?: { error?: { message?: string } } })?.data?.error?.message ??
                    "The action failed. Nothing was changed."}
                </Alert>
              ) : null}
              {mut.isSuccess ? <Alert tone="success">Action completed.</Alert> : null}
            </>
          ) : tab === "related" ? (
            <EmptyState
              title="Related records"
              body="Related records are linked from the API response when the backend returns them for this record. No related records were returned."
            />
          ) : (
            <EmptyState
              title="Audit history"
              body="Audit entries for this record are returned by the admin audit API. No entries were returned yet."
            />
          )}
          <Modal
            title={confirm?.confirm ?? "Confirm action"}
            open={confirm !== null}
            onClose={() => setConfirm(null)}
          >
            <p>
              This action will be recorded in the audit log
              {confirm?.danger ? " and cannot be undone" : ""}.
            </p>
            {confirm?.fields?.map((f) =>
              f.type === "textarea" || f.type === "json" ? (
                <Textarea
                  key={f.name}
                  label={f.label}
                  help={f.help}
                  required={f.required}
                  error={actionErrors[f.name]}
                  value={actionValues[f.name] ?? f.defaultValue ?? ""}
                  onChange={(e) => setActionValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              ) : f.type === "select" || f.type === "boolean" ? (
                <Select
                  key={f.name}
                  label={f.label}
                  help={f.help}
                  required={f.required}
                  error={actionErrors[f.name]}
                  value={actionValues[f.name] ?? f.defaultValue ?? ""}
                  options={
                    f.type === "boolean"
                      ? [
                          { value: "true", label: "Yes" },
                          { value: "false", label: "No" },
                        ]
                      : (f.options ?? [])
                  }
                  onChange={(e) => setActionValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              ) : (
                <Input
                  key={f.name}
                  label={f.label}
                  help={f.help}
                  required={f.required}
                  error={actionErrors[f.name]}
                  type={f.type === "number" ? "number" : "text"}
                  value={actionValues[f.name] ?? f.defaultValue ?? ""}
                  onChange={(e) => setActionValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              ),
            )}
            {confirm?.reason ? (
              <Textarea label="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} required />
            ) : null}
            <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
              <Button variant="secondary" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button
                variant={confirm?.danger ? "danger" : "primary"}
                disabled={confirm?.reason === true && !reason.trim()}
                onClick={() => {
                  if (!confirm) return;
                  const errs: Record<string, string> = {};
                  for (const f of confirm.fields ?? []) {
                    const val = actionValues[f.name] ?? f.defaultValue ?? "";
                    if (f.required && !val.trim()) errs[f.name] = `${f.label} is required.`;
                    if (f.type === "number" && val && Number.isNaN(Number(val)))
                      errs[f.name] = `${f.label} must be a number.`;
                    if (f.type === "json" && val.trim()) {
                      try {
                        JSON.parse(val);
                      } catch {
                        errs[f.name] = `${f.label} is not valid JSON.`;
                      }
                    }
                  }
                  if (Object.keys(errs).length) {
                    setActionErrors(errs);
                    return;
                  }
                  const action = confirm;
                  const values = { ...actionValues };
                  setConfirm(null);
                  setReason("");
                  setActionValues({});
                  setActionErrors({});
                  void runAction(action, reason, values);
                }}
              >
                Confirm
              </Button>
            </div>
          </Modal>
        </>
      ) : (
        <EmptyState title="Not found" body="This record does not exist or is not visible to your account." />
      )}
    </div>
  );

  async function runAction(a: AdminAction, r?: string, extra?: Record<string, string>) {
    try {
      const body: Record<string, unknown> = { ...(a.body ?? {}) };
      for (const f of a.fields ?? []) {
        const raw = extra?.[f.name] ?? f.defaultValue ?? "";
        const parsed = fieldValueFromString(f, raw);
        if (!parsed.skip) body[f.name] = parsed.value;
      }
      if (r) body.reason = r;
      const version = Number(item?.version ?? 0) || undefined;
      if (version !== undefined) body.version = version;
      await mutate({
        path: hrefFrom(a.path, item ?? {}),
        method: a.method ?? "POST",
        body,
        version,
      }).unwrap();
      toast("Action completed", "success");
      void query.refetch();
    } catch {
      toast("Action failed — nothing was changed", "error");
    }
  }
}

/* ---------------- Admin form ---------------- */
export function AdminFormPage({
  title,
  endpoint,
  permission,
  fields,
  isEdit,
  backHref,
  initialValues,
  notice,
  redirectTo,
}: {
  title: string;
  endpoint: string;
  permission: string;
  fields: AdminFormField[];
  isEdit?: boolean;
  backHref: string;
  /** Exact URL to land on after a successful save. Defaults to
   * backHref (+ the new record id for creates). Set it for sub-resource
   * creates (bins, notes, results…) where backHref/id is not a real page. */
  redirectTo?: string;
  /** Seed values for a create form (e.g. "edit" that really creates a new
   * version). When given, no record is loaded from `endpoint`. */
  initialValues?: Record<string, string>;
  /** Info line shown above the form (e.g. "only DRAFT records can be edited"). */
  notice?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const existing = useGetOneQuery({ path: endpoint }, { skip: !isEdit });
  const [mutate, mut] = useMutateMutation();
  const [values, setValues] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState<string | null>(null);
  const loaded = asObject((existing.data as ApiResponse<unknown> | undefined)?.data);
  // Prefill source: CMS pages keep the editable body on the latest revision
  // (GET /admin/pages/:id returns revisions:[{bodyHtml, version}], no
  // top-level bodyHtml) — without this merge the body field prefills empty
  // and a required bodyHtml blocks every page edit at validation.
  const revisions = loaded && Array.isArray(loaded.revisions) ? (loaded.revisions as unknown[]) : [];
  const prefillSource = loaded && revisions.length > 0 ? { ...loaded, ...asObject(revisions[0]) } : loaded;
  useEffect(() => {
    if (initialValues && Object.keys(values).length === 0) {
      const v: Record<string, string> = {};
      for (const f of fields) v[f.name] = initialValues[f.name] ?? f.defaultValue ?? "";
      setValues(v);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialValues]);
  useEffect(() => {
    if (loaded && Object.keys(values).length === 0) {
      const v: Record<string, string> = {};
      for (const f of fields) v[f.name] = fieldValueToString(prefillSource?.[f.name], f.type);
      setValues(v);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, [dirty]);

  function validate(): boolean {
    const errs: Record<string, string> = {};
    for (const f of fields) {
      const val = values[f.name] ?? "";
      if (f.required && !val.trim()) errs[f.name] = `${f.label} is required.`;
      if (f.type === "number" && val && Number.isNaN(Number(val)))
        errs[f.name] = `${f.label} must be a number.`;
      if (f.type === "json" && val.trim()) {
        try {
          JSON.parse(val);
        } catch {
          errs[f.name] = `${f.label} is not valid JSON.`;
        }
      }
    }
    setErrors(errs);
    setSummary(Object.keys(errs).length ? "Please fix the errors below before saving." : null);
    return Object.keys(errs).length === 0;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    try {
      // Blank optional fields are OMITTED (never sent as "") — the backend
      // 422s on "" for uuid/enum/number fields — and blank nullable fields
      // are sent as null. The record version rides in the body on edits so
      // versioned PATCH schemas (listings, purchase-order receive) validate.
      const body: Record<string, unknown> = {};
      for (const f of fields) {
        const parsed = fieldValueFromString(f, values[f.name]);
        if (!parsed.skip) body[f.name] = parsed.value;
      }
      if (isEdit && loaded?.version !== undefined) body.version = Number(loaded.version);
      const res = await mutate({
        path: endpoint,
        method: isEdit ? "PATCH" : "POST",
        body,
        version: Number(loaded?.version ?? 0) || undefined,
      }).unwrap();
      toast("Saved", "success");
      setDirty(false);
      if (redirectTo) {
        router.push(redirectTo);
        return;
      }
      const id = asObject(res.data)?.id;
      router.push(id ? `${backHref}/${String(id)}` : backHref);
    } catch (err) {
      const msg =
        (err as { data?: { error?: { message?: string; fieldErrors?: Record<string, string[]> } } })?.data?.error
          ?.message ?? "Save failed. Check the values and try again.";
      setSummary(msg);
      const fe = (err as { data?: { error?: { fieldErrors?: Record<string, string[]> } } })?.data?.error
        ?.fieldErrors;
      if (fe) {
        const errs: Record<string, string> = {};
        for (const [k, v] of Object.entries(fe)) errs[k] = v[0] ?? "";
        setErrors(errs);
      }
    }
  }

  return (
    <div>
      <Breadcrumb items={[{ label: "Admin", href: "/admin" }, { label: title }]} />
      <h1>{title}</h1>
      <p style={{ color: "var(--secondary)", fontSize: 14 }}>
        Requires permission <code>{permission}</code>.
        {isEdit && loaded?.version !== undefined ? ` Version ${str(loaded.version)} — stale saves are rejected (409).` : ""}
      </p>
      {notice ? <Alert tone="info">{notice}</Alert> : null}
      {isEdit && existing.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : isEdit && existing.isError ? (
        <ErrorState message="The record could not be loaded for editing." onRetry={() => existing.refetch()} />
      ) : (
        <form onSubmit={submit} noValidate style={{ maxWidth: 640 }}>
          {summary ? (
            <div role="alert">
              <Alert tone="error">{summary}</Alert>
            </div>
          ) : null}
          {dirty ? <Alert tone="warning">You have unsaved changes.</Alert> : null}
          {fields.map((f) =>
            f.type === "textarea" || f.type === "json" ? (
              <Textarea
                key={f.name}
                label={f.label}
                help={f.help}
                required={f.required}
                error={errors[f.name]}
                value={values[f.name] ?? f.defaultValue ?? ""}
                onChange={(e) => {
                  setValues((v) => ({ ...v, [f.name]: e.target.value }));
                  setDirty(true);
                }}
              />
            ) : f.type === "select" || f.type === "boolean" ? (
              <Select
                key={f.name}
                label={f.label}
                help={f.help}
                required={f.required}
                error={errors[f.name]}
                value={values[f.name] ?? f.defaultValue ?? ""}
                options={
                  f.type === "boolean"
                    ? [
                        { value: "", label: "—" },
                        { value: "true", label: "Yes" },
                        { value: "false", label: "No" },
                      ]
                    : (f.options ?? [])
                }
                onChange={(e) => {
                  setValues((v) => ({ ...v, [f.name]: e.target.value }));
                  setDirty(true);
                }}
              />
            ) : (
              <Input
                key={f.name}
                label={f.label}
                help={f.help}
                required={f.required}
                error={errors[f.name]}
                type={f.type === "number" ? "number" : f.type === "password" ? "password" : "text"}
                value={values[f.name] ?? f.defaultValue ?? ""}
                onChange={(e) => {
                  setValues((v) => ({ ...v, [f.name]: e.target.value }));
                  setDirty(true);
                }}
              />
            ),
          )}
          <div style={{ display: "flex", gap: 12 }}>
            <Button type="submit" disabled={mut.isLoading}>
              {mut.isLoading ? "Saving…" : "Save"}
            </Button>
            <a href={backHref}>
              <Button type="button" variant="secondary">
                Cancel
              </Button>
            </a>
          </div>
        </form>
      )}
    </div>
  );
}

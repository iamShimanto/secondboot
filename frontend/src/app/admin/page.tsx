"use client";

import Link from "next/link";
import { useGetListQuery } from "@/services/api";
import { Alert, Breadcrumb, LoadingSkeleton } from "@/components/ui";
import styles from "./dashboard.module.css";

function Kpi({
  label,
  href,
  path,
  params,
}: {
  label: string;
  href: string;
  path: string;
  params?: Record<string, string>;
}) {
  const q = useGetListQuery({ path, params, limit: 1 });
  const total = (q.data as { meta?: { total?: number } } | undefined)?.meta?.total;
  return (
    <Link href={href} className={styles.kpi} aria-label={`${label}: ${q.isLoading ? "loading" : (total ?? "unavailable")}`}>
      <span className={styles.kpiLabel}>{label}</span>
      <span className={styles.kpiValue}>
        {q.isLoading ? "…" : q.isError ? "—" : (total ?? 0)}
      </span>
      <span className={styles.kpiLink}>View →</span>
    </Link>
  );
}

export default function AdminDashboard() {
  return (
    <div>
      <Breadcrumb items={[{ label: "Admin" }]} />
      <h1>Dashboard</h1>
      <p style={{ color: "var(--secondary)" }}>
        Live figures from the admin API. Cards link to the filtered records.
        If a card shows “—”, that API is not returning data yet.
      </p>
      <div className={styles.grid}>
        <Kpi label="Orders awaiting confirmation" href="/admin/orders?status=PLACED" path="/admin/orders" params={{ status: "PLACED" }} />
        <Kpi label="Orders in processing" href="/admin/orders?status=PROCESSING" path="/admin/orders" params={{ status: "PROCESSING" }} />
        <Kpi label="Published listings" href="/admin/listings?status=PUBLISHED" path="/admin/listings" params={{ status: "PUBLISHED" }} />
        <Kpi label="Units in quarantine" href="/admin/inventory/quarantine" path="/admin/inventory/units" params={{ status: "QUARANTINE" }} />
        <Kpi label="Inspections awaiting review" href="/admin/inspections?status=SUBMITTED" path="/admin/inspections" params={{ status: "SUBMITTED" }} />
        <Kpi label="Open returns" href="/admin/returns?status=REQUESTED" path="/admin/returns" params={{ status: "REQUESTED" }} />
        <Kpi label="Open warranty claims" href="/admin/warranty/claims?status=OPEN" path="/admin/warranty/claims" params={{ status: "OPEN" }} />
        <Kpi label="Open tickets" href="/admin/tickets?status=OPEN" path="/admin/tickets" params={{ status: "OPEN" }} />
        <Kpi label="Shipments in transit" href="/admin/shipments?status=IN_TRANSIT" path="/admin/shipments" params={{ status: "IN_TRANSIT" }} />
        <Kpi label="COD settlements pending" href="/admin/cod/settlements?status=EXPECTED" path="/admin/cod/settlements" params={{ status: "EXPECTED" }} />
        <Kpi label="Purchase orders awaiting approval" href="/admin/purchases?status=SUBMITTED" path="/admin/purchases" params={{ status: "SUBMITTED" }} />
        <Kpi label="Draft products" href="/admin/products?status=DRAFT" path="/admin/products" params={{ status: "DRAFT" }} />
      </div>
      <Alert tone="info">
        Figures are permission-scoped: the API only returns records your role
        may see. Charts are omitted until the reporting API returns real
        series data — no trend figures are invented.
      </Alert>
    </div>
  );
}

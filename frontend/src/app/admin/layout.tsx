"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useGetMeQuery } from "@/services/api";
import { Alert, Button, Drawer } from "@/components/ui";
import styles from "./admin.module.css";

const SECTIONS: { title: string; items: { href: string; label: string; perm: string }[] }[] = [
  {
    title: "Overview",
    items: [
      { href: "/admin", label: "Dashboard", perm: "overview.read" },
      { href: "/admin/activity", label: "Activity", perm: "activity.read" },
      { href: "/admin/tasks", label: "Tasks", perm: "tasks.read" },
      { href: "/admin/alerts", label: "Alerts", perm: "alerts.read" },
      { href: "/admin/search", label: "Search", perm: "search.read" },
    ],
  },
  {
    title: "Catalogue",
    items: [
      { href: "/admin/products", label: "Products", perm: "products.read" },
      { href: "/admin/listings", label: "Listings", perm: "listings.read" },
      { href: "/admin/categories", label: "Categories", perm: "categories.read" },
      { href: "/admin/brands", label: "Brands", perm: "brands.read" },
      { href: "/admin/attributes", label: "Attributes", perm: "attributes.read" },
      { href: "/admin/conditions", label: "Conditions", perm: "conditions.read" },
      { href: "/admin/variants", label: "Variants", perm: "variants.read" },
      { href: "/admin/bundles", label: "Bundles", perm: "bundles.read" },
      { href: "/admin/compatibility", label: "Compatibility", perm: "compatibility.read" },
    ],
  },
  {
    title: "Inventory",
    items: [
      { href: "/admin/inventory", label: "Inventory", perm: "inventory.read" },
      { href: "/admin/inventory/units", label: "Units", perm: "inventory.read" },
      { href: "/admin/inventory/batches", label: "Batches", perm: "inventory.read" },
      { href: "/admin/inventory/counts", label: "Stock counts", perm: "inventory.read" },
      { href: "/admin/inventory/adjustments", label: "Adjustments", perm: "inventory.update" },
      { href: "/admin/inventory/transfers", label: "Transfers", perm: "inventory.update" },
      { href: "/admin/warehouses", label: "Warehouses", perm: "warehouses.read" },
    ],
  },
  {
    title: "Purchasing",
    items: [
      { href: "/admin/suppliers", label: "Suppliers", perm: "suppliers.read" },
      { href: "/admin/purchases", label: "Purchase orders", perm: "purchases.read" },
      { href: "/admin/receipts", label: "Receipts", perm: "purchases.read" },
      { href: "/admin/supplier-returns", label: "Supplier returns", perm: "purchases.read" },
      { href: "/admin/supplier-payments", label: "Supplier payments", perm: "finance.read" },
    ],
  },
  {
    title: "Quality & repair",
    items: [
      { href: "/admin/inspections", label: "Inspections", perm: "inspections.read" },
      { href: "/admin/inspection-templates", label: "Inspection templates", perm: "inspections.read" },
      { href: "/admin/quality-control", label: "Quality control", perm: "inspections.approve" },
      { href: "/admin/repairs", label: "Repairs", perm: "repairs.read" },
      { href: "/admin/parts", label: "Parts", perm: "parts.read" },
    ],
  },
  {
    title: "Sales",
    items: [
      { href: "/admin/pricing", label: "Pricing", perm: "pricing.read" },
      { href: "/admin/promotions", label: "Promotions", perm: "promotions.read" },
      { href: "/admin/coupons", label: "Coupons", perm: "coupons.read" },
      { href: "/admin/orders", label: "Orders", perm: "orders.read" },
      { href: "/admin/picking", label: "Picking", perm: "orders.read" },
      { href: "/admin/packing", label: "Packing", perm: "orders.read" },
      { href: "/admin/shipments", label: "Shipments", perm: "shipments.read" },
      { href: "/admin/delivery-exceptions", label: "Delivery exceptions", perm: "shipments.read" },
      { href: "/admin/cod/collections", label: "COD collections", perm: "finance.read" },
      { href: "/admin/cod/settlements", label: "COD settlements", perm: "finance.read" },
    ],
  },
  {
    title: "After-sales",
    items: [
      { href: "/admin/returns", label: "Returns", perm: "returns.read" },
      { href: "/admin/refunds", label: "Refunds", perm: "refunds.read" },
      { href: "/admin/replacements", label: "Replacements", perm: "returns.read" },
      { href: "/admin/warranty/claims", label: "Warranty claims", perm: "warranty.read" },
      { href: "/admin/warranty/policies", label: "Warranty policies", perm: "warranty.read" },
      { href: "/admin/service-jobs", label: "Service jobs", perm: "warranty.read" },
      { href: "/admin/pickups", label: "Pickups", perm: "returns.read" },
    ],
  },
  {
    title: "Customers & support",
    items: [
      { href: "/admin/customers", label: "Customers", perm: "customers.read" },
      { href: "/admin/tickets", label: "Tickets", perm: "tickets.read" },
    ],
  },
  {
    title: "Finance",
    items: [
      { href: "/admin/finance", label: "Finance", perm: "finance.read" },
      { href: "/admin/finance/invoices", label: "Invoices", perm: "finance.read" },
      { href: "/admin/finance/expenses", label: "Expenses", perm: "finance.read" },
      { href: "/admin/finance/journals", label: "Journals", perm: "finance.read" },
      { href: "/admin/finance/reconciliation", label: "Reconciliation", perm: "finance.read" },
      { href: "/admin/reports", label: "Reports", perm: "reports.read" },
    ],
  },
  {
    title: "Content",
    items: [
      { href: "/admin/cms", label: "CMS", perm: "cms.read" },
      { href: "/admin/cms/pages", label: "Pages", perm: "cms.read" },
      { href: "/admin/cms/blog", label: "Blog", perm: "cms.read" },
      { href: "/admin/cms/banners", label: "Banners", perm: "cms.read" },
      { href: "/admin/cms/faqs", label: "FAQs", perm: "cms.read" },
      { href: "/admin/marketing", label: "Marketing", perm: "marketing.read" },
    ],
  },
  {
    title: "Administration",
    items: [
      { href: "/admin/staff", label: "Staff", perm: "staff.read" },
      { href: "/admin/roles", label: "Roles", perm: "roles.read" },
      { href: "/admin/permissions", label: "Permissions", perm: "roles.read" },
      { href: "/admin/audit", label: "Audit log", perm: "audit.read" },
      { href: "/admin/settings", label: "Settings", perm: "settings.read" },
      { href: "/admin/integrations", label: "Integrations", perm: "integrations.read" },
    ],
  },
];

function SidebarNav({ collapsed }: { collapsed: boolean }) {
  const pathname = usePathname();
  const { data } = useGetMeQuery();
  const perms = new Set(
    ((data as { data?: { permissions?: string[] } } | undefined)?.data?.permissions ?? []),
  );
  const isOwner = ((data as { data?: { role?: string; roles?: string[] } } | undefined)?.data?.role === "owner" ||
    ((data as { data?: { roles?: string[] } } | undefined)?.data?.roles ?? []).includes("owner"));
  return (
    <nav aria-label="Admin sections">
      {SECTIONS.map((s) => {
        const visible = s.items.filter((it) => isOwner || perms.size === 0 || perms.has(it.perm));
        if (visible.length === 0) return null;
        return (
          <div key={s.title} className={styles.section}>
            {!collapsed ? <p className={styles.sectionTitle}>{s.title}</p> : null}
            {visible.map((it) => (
              <Link
                key={it.href}
                href={it.href}
                aria-current={pathname === it.href ? "page" : undefined}
                className={`${styles.navLink} ${pathname === it.href ? styles.navActive : ""}`}
                title={it.label}
              >
                {collapsed ? it.label.charAt(0) : it.label}
              </Link>
            ))}
          </div>
        );
      })}
    </nav>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [q, setQ] = useState("");
  const { data, isLoading, isError } = useGetMeQuery();
  const me = (data as { data?: { name?: string; email?: string; isStaff?: boolean; role?: string } } | undefined)?.data;
  if (isLoading) return <p style={{ padding: 24 }}>Checking your session…</p>;
  if (isError || !me)
    return (
      <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
        <Alert tone="warning">
          This area is for staff. Please <Link href="/login">sign in</Link> with
          a staff account. Unauthenticated visitors are redirected here
          instead of seeing admin data.
        </Alert>
      </div>
    );
  if (me.isStaff === false && me.role !== "owner" && me.role !== "staff")
    return (
      <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
        <Alert tone="error">
          Your account does not have staff access. If you are staff, ask an
          owner to grant your role.
        </Alert>
      </div>
    );
  return (
    <div className={styles.shell}>
      <aside className={`${styles.sidebar} ${collapsed ? styles.collapsed : ""}`} aria-label="Admin sidebar">
        <div className={styles.sideHead}>
          <Link href="/admin" className={styles.brand}>SecondBoot Admin</Link>
          <button
            className={styles.collapseBtn}
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
          >
            {collapsed ? "»" : "«"}
          </button>
        </div>
        <SidebarNav collapsed={collapsed} />
      </aside>
      <div className={styles.main}>
        <header className={styles.topbar}>
          <button className={styles.menuBtn} aria-label="Open admin navigation" onClick={() => setDrawer(true)}>
            ☰
          </button>
          <form
            role="search"
            className={styles.topSearch}
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim()) router.push(`/admin/search?q=${encodeURIComponent(q.trim())}`);
            }}
          >
            <label className="sr-only" htmlFor="admin-search">Search admin records</label>
            <input
              id="admin-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search orders, units, customers…"
            />
          </form>
          <span className={styles.user}>{me.name ?? me.email}</span>
          <Link href="/" className={styles.user}>View storefront</Link>
        </header>
        <div className={styles.content}>{children}</div>
      </div>
      <Drawer title="Admin navigation" open={drawer} onClose={() => setDrawer(false)}>
        <SidebarNav collapsed={false} />
      </Drawer>
    </div>
  );
}

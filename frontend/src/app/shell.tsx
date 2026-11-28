"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSelector } from "react-redux";
import type { RootState } from "@/store";
import { useGetListQuery, useGetMeQuery } from "@/services/api";
import { Button, Drawer } from "@/components/ui";
import styles from "./shell.module.css";

function SearchBox() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  // NOTE: the backend has no /catalog/search/suggestions endpoint (404,
  // verified 2026-11-28) — suggestions come from the search endpoint itself.
  const sug = useGetListQuery(
    { path: "/catalog/search", params: { q }, limit: 6 },
    { skip: q.trim().length < 2 },
  );
  const items = Array.isArray((sug.data as { data?: unknown } | undefined)?.data)
    ? ((sug.data as { data: { title?: string; name?: string; slug?: string }[] }).data)
    : [];
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);
  return (
    <div ref={boxRef} className={styles.searchWrap}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
        }}
      >
        <label className="sr-only" htmlFor="site-search">
          Search devices
        </label>
        <input
          id="site-search"
          type="search"
          value={q}
          autoComplete="off"
          placeholder="Search phones, laptops, monitors…"
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
          }}
          className={styles.searchInput}
          aria-expanded={open && items.length > 0}
        />
      </form>
      {open && items.length > 0 ? (
        <ul role="listbox" aria-label="Search suggestions" className={styles.suggestions}>
          {items.map((it) => (
            <li key={it.slug ?? it.title} role="option" aria-selected={false}>
              <Link
                href={`/products/${it.slug}`}
                onClick={() => setOpen(false)}
              >
                {it.title ?? it.name}
              </Link>
            </li>
          ))}
          <li>
            <Link href={`/search?q=${encodeURIComponent(q)}`} onClick={() => setOpen(false)}>
              See all results for “{q}”
            </Link>
          </li>
        </ul>
      ) : null}
    </div>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const [navOpen, setNavOpen] = useState(false);
  const cartCount = useSelector((s: RootState) => s.localCart.reduce((n, i) => n + i.quantity, 0));
  const compareCount = useSelector((s: RootState) => s.compare.length);
  const { data: meData } = useGetMeQuery();
  const me = (meData as { data?: { name?: string; email?: string } } | undefined)?.data;
  const cats = useGetListQuery({ path: "/catalog/categories", limit: 12 });
  const catItems = Array.isArray((cats.data as { data?: unknown } | undefined)?.data)
    ? ((cats.data as { data: { slug: string; title: string }[] }).data)
    : [];
  const isAdmin = pathname.startsWith("/admin");
  if (isAdmin) return null;
  return (
    <header className={styles.header}>
      <div className={`container ${styles.headerInner}`}>
        <button
          className={styles.menuBtn}
          aria-label="Open navigation menu"
          aria-expanded={navOpen}
          onClick={() => setNavOpen(true)}
        >
          ☰
        </button>
        <Link href="/" className={styles.brand} aria-label="SecondBoot home">
          <span className={styles.brandMark}>2nd</span> SecondBoot
        </Link>
        <nav aria-label="Categories" className={styles.catNav}>
          {catItems.slice(0, 6).map((c) => (
            <Link key={c.slug} href={`/categories/${c.slug}`}>
              {c.title}
            </Link>
          ))}
          <Link href="/categories">All categories</Link>
        </nav>
        <SearchBox />
        <nav aria-label="Account and cart" className={styles.actions}>
          <Link href="/compare" aria-label={`Compare (${compareCount} items)`}>
            Compare{compareCount > 0 ? ` (${compareCount})` : ""}
          </Link>
          <Link href={me ? "/account" : "/login"}>
            {me ? (me.name ?? "Account") : "Sign in"}
          </Link>
          <Link href="/cart" aria-label={`Cart, ${cartCount} items`}>
            Cart{cartCount > 0 ? ` (${cartCount})` : ""}
          </Link>
        </nav>
      </div>
      <Drawer title="Browse categories" open={navOpen} onClose={() => setNavOpen(false)}>
        <nav aria-label="Mobile categories" style={{ display: "grid", gap: 4 }}>
          <Link href="/" onClick={() => setNavOpen(false)}>Home</Link>
          <Link href="/products" onClick={() => setNavOpen(false)}>All products</Link>
          <Link href="/deals" onClick={() => setNavOpen(false)}>Deals</Link>
          {catItems.map((c) => (
            <Link key={c.slug} href={`/categories/${c.slug}`} onClick={() => setNavOpen(false)}>
              {c.title}
            </Link>
          ))}
          <Link href="/brands" onClick={() => setNavOpen(false)}>Brands</Link>
          <Link href="/help" onClick={() => setNavOpen(false)}>Help</Link>
          <Link href="/track-order" onClick={() => setNavOpen(false)}>Track order</Link>
        </nav>
      </Drawer>
    </header>
  );
}

export function SiteFooter() {
  const pathname = usePathname();
  if (pathname.startsWith("/admin")) return null;
  return (
    <footer className={styles.footer}>
      <div className="container">
        <div className={styles.footerGrid}>
          <div>
            <p className={styles.brand}>SecondBoot</p>
            <p>New, open-box, pre-owned and refurbished electronics — inspected, graded and honestly described.</p>
          </div>
          <nav aria-label="Shop">
            <p className={styles.footerTitle}>Shop</p>
            <Link href="/products">All products</Link>
            <Link href="/categories">Categories</Link>
            <Link href="/brands">Brands</Link>
            <Link href="/deals">Deals</Link>
            <Link href="/bundles">Bundles</Link>
          </nav>
          <nav aria-label="Help">
            <p className={styles.footerTitle}>Help</p>
            <Link href="/help">Help centre</Link>
            <Link href="/faq">FAQ</Link>
            <Link href="/track-order">Track order</Link>
            <Link href="/warranty-lookup">Warranty lookup</Link>
            <Link href="/contact">Contact</Link>
          </nav>
          <nav aria-label="Policies">
            <p className={styles.footerTitle}>Policies</p>
            <Link href="/shipping-policy">Shipping</Link>
            <Link href="/return-policy">Returns</Link>
            <Link href="/warranty-policy">Warranty</Link>
            <Link href="/privacy-policy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/condition-guide">Condition guide</Link>
            <Link href="/inspection-guide">Inspection guide</Link>
          </nav>
        </div>
        <p className={styles.copy}>© {new Date().getFullYear()} SecondBoot. Prices in BDT (৳). All times Asia/Dhaka.</p>
      </div>
    </footer>
  );
}

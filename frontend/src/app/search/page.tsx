"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import CatalogPage from "@/components/catalog-page";
import { Breadcrumb, Button, LoadingSkeleton } from "@/components/ui";

function SearchInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const q = sp.get("q") ?? "";
  const [value, setValue] = useState(q);
  // The search API requires a non-empty q (422 otherwise), so an empty
  // query renders the search landing instead of calling it.
  if (!q.trim()) {
    return (
      <div className="container" style={{ paddingTop: 24 }}>
        <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Search" }]} />
        <h1>Search</h1>
        <p style={{ color: "var(--secondary)" }}>
          Search phones, laptops, monitors and more — every listing is quality-checked before it goes live.
        </p>
        <form
          role="search"
          style={{ display: "flex", gap: 8, maxWidth: 560 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim()) router.push(`/search?q=${encodeURIComponent(value.trim())}`);
          }}
        >
          <label className="sr-only" htmlFor="search-page-input">
            Search devices
          </label>
          <input
            id="search-page-input"
            type="search"
            value={value}
            autoComplete="off"
            placeholder="Search phones, laptops, monitors…"
            onChange={(e) => setValue(e.target.value)}
            style={{ flex: 1, minHeight: 44, padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--elevated)" }}
          />
          <Button type="submit">Search</Button>
        </form>
      </div>
    );
  }
  return (
    <CatalogPage
      title={`Results for “${q}”`}
      endpoint={`/catalog/search?q=${encodeURIComponent(q)}`}
    />
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={6} /></div>}>
      <SearchInner />
    </Suspense>
  );
}

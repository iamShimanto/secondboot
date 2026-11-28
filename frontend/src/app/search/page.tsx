"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import CatalogPage from "@/components/catalog-page";
import { LoadingSkeleton } from "@/components/ui";

function SearchInner() {
  const sp = useSearchParams();
  const q = sp.get("q") ?? "";
  return (
    <CatalogPage
      title={q ? `Results for “${q}”` : "Search"}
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

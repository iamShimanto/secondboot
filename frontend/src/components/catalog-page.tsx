"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ProductCard } from "@/components/product-card";
import { ListToolbar, useListState } from "@/components/templates";
import { Drawer } from "@/components/ui";
import styles from "./catalog-page.module.css";
import {
  Breadcrumb,
  Button,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Pagination,
  Select,
} from "@/components/ui";
import type { Product } from "@/lib/types";

const SORTS = [
  { value: "", label: "Relevance" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "newest", label: "Newest" },
];

export default function CatalogPage({
  title,
  endpoint,
  condition,
  searchKey = "search",
}: {
  title: string;
  endpoint: string;
  condition?: string;
  /** URL param the toolbar search box reads and writes. Defaults to
   * "search"; the search page passes "q" because the search backend is
   * driven by `q` and ignores `search`. */
  searchKey?: string;
}) {
  const searchParams = useSearchParams();
  const conditionParam = searchParams.get("condition") ?? condition ?? "";
  const categoryParam = searchParams.get("category") ?? "";
  const minPrice = searchParams.get("minPrice") ?? "";
  const maxPrice = searchParams.get("maxPrice") ?? "";
  const { query, items, totalPages, page, search, sort, setParams } = useListState(endpoint, 24);
  // With a custom searchKey the toolbar value comes from that URL param
  // (which useListState already forwards to the API as a filter), not from
  // the `search` param the other catalogue pages use.
  const toolbarSearch = searchKey === "search" ? search : (searchParams.get(searchKey) ?? "");
  const handleSearch = (v: string) =>
    searchKey === "search"
      ? setParams({ search: v, page: "1" })
      : setParams({ [searchKey]: v || undefined, page: "1" });
  const handleReset = () =>
    setParams({
      search: undefined,
      sort: undefined,
      condition: undefined,
      minPrice: undefined,
      maxPrice: undefined,
      category: undefined,
      ...(searchKey === "search" ? {} : { [searchKey]: undefined }),
      page: "1",
    });
  const [drawer, setDrawer] = useState(false);
  const products = items as unknown as Product[];
  const filters = (
    <>
      <Select
        label="Condition"
        value={conditionParam}
        options={[
          { value: "", label: "Any condition" },
          { value: "new", label: "New" },
          { value: "open-box", label: "Open-box" },
          { value: "like-new", label: "Like-new" },
          { value: "refurbished", label: "Refurbished" },
          { value: "used-a", label: "Used — Grade A" },
          { value: "used-b", label: "Used — Grade B" },
          { value: "used-c", label: "Used — Grade C" },
          { value: "parts-only", label: "Parts-only" },
        ]}
        onChange={(e) => setParams({ condition: e.target.value || undefined, page: "1" })}
      />
      <div style={{ display: "flex", gap: 8 }}>
        <label>
          Min price (৳)
          <input
            type="number"
            min={0}
            defaultValue={minPrice}
            onBlur={(e) => setParams({ minPrice: e.target.value || undefined, page: "1" })}
            style={{ width: "100%", minHeight: 44, padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--elevated)" }}
          />
        </label>
        <label>
          Max price (৳)
          <input
            type="number"
            min={0}
            defaultValue={maxPrice}
            onBlur={(e) => setParams({ maxPrice: e.target.value || undefined, page: "1" })}
            style={{ width: "100%", minHeight: 44, padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--elevated)" }}
          />
        </label>
      </div>
      {categoryParam ? (
        <p>
          Category: <strong>{categoryParam}</strong>{" "}
          <Button variant="ghost" size="sm" onClick={() => setParams({ category: undefined, page: "1" })}>
            Clear
          </Button>
        </p>
      ) : null}
    </>
  );
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: title }]} />
      <h1>{title}</h1>
      <ListToolbar
        search={toolbarSearch}
        sort={sort}
        sortOptions={SORTS}
        onSearch={handleSearch}
        onSort={(v) => setParams({ sort: v, page: "1" })}
        onReset={handleReset}
      />
      <Button variant="secondary" onClick={() => setDrawer(true)} aria-label="Open filters">
        Filters
      </Button>
      <div className={styles.catalogLayout}>
        <aside aria-label="Filters" className={styles.rail}>
          <div style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 16 }}>
            {filters}
          </div>
        </aside>
        <div>
          {query.isLoading ? (
            <LoadingSkeleton rows={6} />
          ) : query.isError ? (
            <ErrorState
              message="The catalogue could not be loaded. The service may be unavailable."
              onRetry={() => query.refetch()}
            />
          ) : products.length === 0 ? (
            <EmptyState
              title="No devices match these filters"
              body="Try widening the price range, clearing the condition filter, or searching for a different model."
            />
          ) : (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 16 }}>
                {products.map((p) => (
                  <ProductCard key={p.id ?? p.slug} product={p} />
                ))}
              </div>
              <Pagination page={page} totalPages={totalPages} onPage={(p) => setParams({ page: String(p) })} />
            </>
          )}
        </div>
      </div>
      <Drawer title="Filters" open={drawer} onClose={() => setDrawer(false)}>
        {filters}
        <Button onClick={() => setDrawer(false)}>Show results</Button>
      </Drawer>
    </div>
  );
}

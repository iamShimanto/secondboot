"use client";

import Link from "next/link";
import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "@/store";
import { toggleCompare } from "@/store";
import { formatBDT } from "@/lib/format";
import { Button, StatusBadge, useToast } from "@/components/ui";
import { useAddCartItemMutation } from "@/services/api";
import styles from "./product-card.module.css";
import type { Product } from "@/lib/types";
import { normalizeProduct } from "@/lib/types";

function imageOf(p: Product): string | undefined {
  if (!p.images || p.images.length === 0) return undefined;
  const first = p.images[0];
  if (!first) return undefined;
  return typeof first === "string" ? first : first.url;
}

function nameOf(p: Product): string {
  return p.name ?? p.model ?? p.slug;
}

export function ProductCard({ product: raw }: { product: Product }) {
  const product = normalizeProduct(raw);
  const dispatch = useDispatch();
  const toast = useToast();
  const inCompare = useSelector((s: RootState) =>
    s.compare.some((c) => c.slug === product.slug),
  );
  const [addToCart, addState] = useAddCartItemMutation();
  const img = imageOf(product);
  const price = product.priceMinor;
  const soldOut =
    product.availability === "sold_out" ||
    product.status === "sold_out" ||
    (product.stockQty !== null && product.stockQty !== undefined && product.stockQty <= 0);
  return (
    <article className={styles.card}>
      <Link href={`/products/${product.slug}`} className={styles.imageLink} aria-label={nameOf(product)}>
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt={nameOf(product)} loading="lazy" className={styles.image} />
        ) : (
          <div className={styles.noImage} aria-hidden="true">
            SecondBoot
          </div>
        )}
      </Link>
      <div className={styles.body}>
        <p className={styles.meta}>
          {product.brandName ?? (typeof product.brand === "object" ? product.brand?.name : product.brand) ?? ""}
          {product.conditionLabel ?? product.condition ? ` · ${product.conditionLabel ?? product.condition}` : ""}
        </p>
        <h3 className={styles.name}>
          <Link href={`/products/${product.slug}`}>{nameOf(product)}</Link>
        </h3>
        {product.warrantySummary ?? product.warrantyMonths ? (
          <p className={styles.warranty}>
            Warranty: {product.warrantySummary ?? `${product.warrantyMonths} months`}
          </p>
        ) : null}
        <p className={styles.price}>
          {price !== null && price !== undefined ? formatBDT(price) : "Price on request"}
          {product.compareAtMinor && product.compareAtMinor > (price ?? 0) ? (
            <s className={styles.compareAt}>{formatBDT(product.compareAtMinor)}</s>
          ) : null}
        </p>
        {soldOut ? (
          <StatusBadge status="Sold out" />
        ) : (
          <div className={styles.actions}>
            <Button
              size="sm"
              disabled={addState.isLoading}
              onClick={async () => {
                try {
                  await addToCart({ listingId: product.id, quantity: 1 }).unwrap();
                  toast("Added to cart", "success");
                } catch {
                  toast("Could not add to cart — the item may no longer be available", "error");
                }
              }}
            >
              Add to cart
            </Button>
            <Button
              size="sm"
              variant={inCompare ? "primary" : "secondary"}
              aria-pressed={inCompare}
              onClick={() =>
                dispatch(
                  toggleCompare({
                    slug: product.slug,
                    name: nameOf(product),
                    categorySlug: product.categorySlug ?? undefined,
                  }),
                )
              }
            >
              {inCompare ? "In compare" : "Compare"}
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}

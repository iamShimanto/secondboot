"use client";

import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useAddCartItemMutation, useGetOneQuery, useMutateMutation } from "@/services/api";
import { toggleCompare, pushRecent } from "@/store";
import type { RootState } from "@/store";
import { formatBDT, maskIdentifier } from "@/lib/format";
import {
  Alert,
  Breadcrumb,
  Button,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatusBadge,
  Tabs,
  useToast,
} from "@/components/ui";
import { asObject, str } from "@/components/templates";
import type { Product } from "@/lib/types";
import { normalizeProduct } from "@/lib/types";
import styles from "./product-detail.module.css";
import { useEffect } from "react";

export default function ProductDetail({
  slug,
  serverProduct,
  unavailable,
}: {
  slug: string;
  serverProduct: Product | null;
  unavailable?: boolean;
}) {
  const params = useParams();
  const realSlug = typeof params?.slug === "string" ? params.slug : slug;
  const dispatch = useDispatch();
  const toast = useToast();
  const [tab, setTab] = useState("specs");
  const [selectedImage, setSelectedImage] = useState(0);
  const [qty, setQty] = useState(1);
  const clientQuery = useGetOneQuery(
    { path: `/catalog/products/${realSlug}` },
    { skip: !!serverProduct || unavailable === true },
  );
  const live = asObject((clientQuery.data as { data?: unknown } | undefined)?.data) as unknown as Product | null;
  const rawProduct = serverProduct ?? live;
  const product = rawProduct ? normalizeProduct(rawProduct) : null;
  const [addToCart, addState] = useAddCartItemMutation();
  const [mutateWishlist, wishlistState] = useMutateMutation();
  const inCompare = useSelector((s: RootState) => s.compare.some((c) => c.slug === realSlug));

  useEffect(() => {
    if (product) dispatch(pushRecent({ slug: product.slug, name: product.name ?? product.slug }));
  }, [product?.slug]);

  if (unavailable) {
    return (
      <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
        <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Products", href: "/products" }, { label: realSlug }]} />
        <ErrorState
          message="The product service is unavailable right now. Please try again in a moment."
          onRetry={() => window.location.reload()}
        />
      </div>
    );
  }
  if (!serverProduct && clientQuery.isLoading) {
    return (
      <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
        <LoadingSkeleton rows={6} />
      </div>
    );
  }
  if (!serverProduct && clientQuery.isError) {
    return (
      <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
        <ErrorState message="This product could not be loaded." onRetry={() => clientQuery.refetch()} />
      </div>
    );
  }
  if (!product) {
    return (
      <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
        <EmptyState title="Product not found" body="This listing may have been removed or sold." action={<a href="/products"><Button>Browse products</Button></a>} />
      </div>
    );
  }

  const images = (product.images ?? []).map((im) => (typeof im === "string" ? { url: im, alt: product.name } : im));
  const mainImage = images[selectedImage];
  const soldOut =
    product.availability === "sold_out" || product.status === "sold_out";
  const price = product.priceMinor;
  const ld = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description ?? undefined,
    offers:
      price !== null && price !== undefined
        ? {
            "@type": "Offer",
            price: price / 100,
            priceCurrency: "BDT",
            availability: soldOut
              ? "https://schema.org/OutOfStock"
              : "https://schema.org/InStock",
            url: `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/products/${product.slug}`,
          }
        : undefined,
  };

  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <Breadcrumb
        items={[
          { label: "Home", href: "/" },
          { label: "Products", href: "/products" },
          { label: product.name ?? product.slug },
        ]}
      />
      <div className={styles.layout}>
        <div>
          <div className={styles.gallery}>
            {mainImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mainImage.url} alt={mainImage.alt ?? product.name ?? ""} className={styles.mainImage} />
            ) : (
              <div className={styles.noImage}>No photo available</div>
            )}
          </div>
          {images.length > 1 ? (
            <div className={styles.thumbs} role="list" aria-label="Product photos">
              {images.map((im, i) => (
                <button
                  key={i}
                  role="listitem"
                  aria-label={`Photo ${i + 1}`}
                  aria-pressed={selectedImage === i}
                  className={`${styles.thumb} ${selectedImage === i ? styles.thumbActive : ""}`}
                  onClick={() => setSelectedImage(i)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={im.url} alt="" />
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className={styles.summary}>
          <p className={styles.meta}>
            {product.brandName ?? (typeof product.brand === "object" ? product.brand?.name : "")}
            {product.conditionLabel ?? product.condition ? ` · ${product.conditionLabel ?? product.condition}` : ""}
          </p>
          <h1>{product.name}</h1>
          {product.status ? <StatusBadge status={product.status} /> : null}
          <p className={styles.price}>{price !== null && price !== undefined ? formatBDT(price) : "Price on request"}</p>
          {product.warrantySummary ?? product.warrantyMonths ? (
            <p>Warranty: {product.warrantySummary ?? `${product.warrantyMonths} months`}</p>
          ) : null}
          {product.stockQty !== null && product.stockQty !== undefined ? (
            <p>{product.stockQty > 0 ? `${product.stockQty} in stock` : "Out of stock"}</p>
          ) : null}
          {product.description ? <p>{product.description}</p> : null}
          {soldOut ? (
            <Alert tone="warning">This device is sold out. Browse similar devices in the same category.</Alert>
          ) : (
            <div className={styles.buyBox}>
              <label>
                Quantity
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
                  style={{ width: 80, minHeight: 44, marginLeft: 8, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 8 }}
                />
              </label>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <Button
                  size="lg"
                  disabled={addState.isLoading}
                  onClick={async () => {
                    try {
                      await addToCart({ listingId: product.id, quantity: qty }).unwrap();
                      toast("Added to cart", "success");
                    } catch {
                      toast("Could not add to cart — availability may have changed", "error");
                    }
                  }}
                >
                  Add to cart
                </Button>
                <Button
                  size="lg"
                  variant="secondary"
                  disabled={wishlistState.isLoading}
                  onClick={async () => {
                    try {
                      await mutateWishlist({ path: "/account/wishlist", method: "POST", body: { listingId: product.id } }).unwrap();
                      toast("Saved to wishlist", "success");
                    } catch {
                      toast("Could not save to wishlist — sign in and try again.", "error");
                    }
                  }}
                >
                  Save to wishlist
                </Button>
                <Button
                  size="lg"
                  variant={inCompare ? "primary" : "secondary"}
                  aria-pressed={inCompare}
                  onClick={() =>
                    dispatch(
                      toggleCompare({
                        slug: product.slug,
                        name: product.name ?? product.slug,
                        categorySlug: product.categorySlug ?? undefined,
                      }),
                    )
                  }
                >
                  {inCompare ? "In compare" : "Compare"}
                </Button>
              </div>
            </div>
          )}
          <p style={{ fontSize: 14, color: "var(--secondary)" }}>
            Delivery estimate: shown at checkout based on your address. COD
            available across Bangladesh.
          </p>
        </div>
      </div>

      <Tabs
        tabs={[
          { id: "specs", label: "Specifications" },
          { id: "inspection", label: "Inspection & defects" },
          { id: "warranty", label: "Warranty & returns" },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "specs" ? (
        <div>
          {product.attributes && product.attributes.length > 0 ? (
            <dl className={styles.specs}>
              {product.attributes.map((a) => (
                <div key={a.key} className={styles.specRow}>
                  <dt>{a.label}</dt>
                  <dd>
                    {Array.isArray(a.value) ? a.value.join(", ") : String(a.value ?? "—")}
                    {a.unit ? ` ${a.unit}` : ""}
                  </dd>
                </div>
              ))}
            </dl>
          ) : product.specs ? (
            <dl className={styles.specs}>
              {Object.entries(product.specs).map(([k, v]) => (
                <div key={k} className={styles.specRow}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <EmptyState title="No specifications published" body="Specifications for this device have not been published yet." />
          )}
          <p style={{ fontSize: 13, color: "var(--secondary)" }}>
            Serial numbers and IMEI are never shown in full on public pages.
            {product.id ? ` Internal reference: ${maskIdentifier(product.id)}` : ""}
          </p>
        </div>
      ) : tab === "inspection" ? (
        <div>
          {product.inspectionSummary ? <p>{product.inspectionSummary}</p> : <p>Inspection summary has not been published for this listing.</p>}
          {product.defects && product.defects.length > 0 ? (
            <ul>
              {product.defects.map((d, i) => (
                <li key={i}>
                  <strong>{d.severity}:</strong> {d.description}
                </li>
              ))}
            </ul>
          ) : (
            <p>No defects disclosed for this device.</p>
          )}
          <p>
            <Link href="/inspection-guide">How our inspection works</Link> ·{" "}
            <Link href="/condition-guide">Condition grades explained</Link>
          </p>
        </div>
      ) : (
        <div>
          <p>
            {product.warrantySummary ??
              "Warranty terms are stated on the listing. Parts-only devices carry the restrictions disclosed on the listing."}
          </p>
          <p>
            Returns: see the <Link href="/return-policy">return policy</Link>.
            Warranty claims: <Link href="/account/warranty">your warranty claims</Link>.
          </p>
        </div>
      )}
      <p style={{ marginTop: 32 }}>
        <Link href="/products">← Back to all products</Link>
      </p>
    </div>
  );
}

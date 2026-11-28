"use client";

import Link from "next/link";
import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "@/store";
import { removeLocalItem, setLocalQty } from "@/store";
import { useGetOneQuery, useUpdateCartItemMutation, useRemoveCartItemMutation, useApplyCouponMutation } from "@/services/api";
import { formatBDT } from "@/lib/format";
import {
  Alert,
  Breadcrumb,
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingSkeleton,
  useToast,
} from "@/components/ui";
import { asArray, asObject, str } from "@/components/templates";
import { useState } from "react";

export default function CartPage() {
  const toast = useToast();
  const dispatch = useDispatch();
  const local = useSelector((s: RootState) => s.localCart);
  const server = useGetOneQuery({ path: "/cart" });
  const serverCart = asObject((server.data as { data?: unknown } | undefined)?.data);
  const serverItems = serverCart ? asArray(serverCart.items) : [];
  const [updateItem] = useUpdateCartItemMutation();
  const [removeItem] = useRemoveCartItemMutation();
  const [applyCoupon, couponState] = useApplyCouponMutation();
  const [coupon, setCoupon] = useState("");

  const serverTotal = serverCart
    ? Number(serverCart.totalMinor ?? serverCart.subtotalMinor ?? 0)
    : 0;
  const localTotal = local.reduce((n, i) => n + i.priceMinor * i.quantity, 0);

  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Cart" }]} />
      <h1>Your cart</h1>
      {server.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : server.isError ? (
        <Alert tone="warning">
          The server cart could not be loaded (the cart service may be
          unavailable). Items you added on this device are shown below.
        </Alert>
      ) : null}

      {serverItems.length === 0 && local.length === 0 ? (
        <EmptyState
          title="Your cart is empty"
          body="Browse verified devices and add one to your cart."
          action={<a href="/products"><Button>Browse products</Button></a>}
        />
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 24, alignItems: "start" }}>
          <div>
            {serverItems.length > 0 ? (
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}>
                {serverItems.map((it) => {
                  // Backend cart item: {id, listingId, quantity, unitPriceMinor,
                  //   lineTotalMinor, listing: {title, priceMinor, condition: {label}}}
                  const listing = (it.listing ?? {}) as Record<string, unknown>;
                  const cond = listing.condition as Record<string, unknown> | undefined;
                  const itemName = str(listing.title ?? it.name);
                  const unitPrice = Number(it.unitPriceMinor ?? listing.priceMinor ?? it.priceMinor ?? 0);
                  return (
                  <li key={str(it.id)} style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 16, display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <strong>{itemName}</strong>
                      <p style={{ margin: "4px 0 0", color: "var(--secondary)", fontSize: 14 }}>
                        {str(cond?.label ?? it.condition)} · {formatBDT(unitPrice)} each
                      </p>
                    </div>
                    <label>
                      Qty
                      <input
                        type="number"
                        min={1}
                        max={10}
                        defaultValue={Number(it.quantity ?? 1)}
                        aria-label={`Quantity for ${itemName}`}
                        onBlur={async (e) => {
                          try {
                            await updateItem({ id: str(it.id), quantity: Number(e.target.value) || 1 }).unwrap();
                          } catch {
                            toast("Could not update quantity — stock may have changed", "error");
                          }
                        }}
                        style={{ width: 72, minHeight: 44, marginLeft: 8, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 8 }}
                      />
                    </label>
                    <Button
                      variant="ghost"
                      onClick={async () => {
                        try {
                          await removeItem(str(it.id)).unwrap();
                          toast("Removed from cart", "info");
                        } catch {
                          toast("Could not remove item", "error");
                        }
                      }}
                    >
                      Remove
                    </Button>
                  </li>
                  );
                })}
              </ul>
            ) : null}
            {local.length > 0 ? (
              <>
                {serverItems.length > 0 ? <p style={{ marginTop: 16 }}>Items saved on this device:</p> : null}
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}>
                  {local.map((it) => (
                    <li key={it.listingId} style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 16, display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
                      <div style={{ flex: 1, minWidth: 200 }}>
                        <Link href={`/products/${it.slug}`}><strong>{it.name}</strong></Link>
                        <p style={{ margin: "4px 0 0", color: "var(--secondary)", fontSize: 14 }}>
                          {it.condition ?? ""} · {formatBDT(it.priceMinor)} each
                        </p>
                      </div>
                      <label>
                        Qty
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={it.quantity}
                          aria-label={`Quantity for ${it.name}`}
                          onChange={(e) => dispatch(setLocalQty({ listingId: it.listingId, quantity: Number(e.target.value) || 1 }))}
                          style={{ width: 72, minHeight: 44, marginLeft: 8, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 8 }}
                        />
                      </label>
                      <Button variant="ghost" onClick={() => dispatch(removeLocalItem(it.listingId))}>
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {server.isError && serverItems.length === 0 && local.length === 0 ? (
              <ErrorState message="The cart service is unavailable." onRetry={() => server.refetch()} />
            ) : null}
          </div>
          <aside style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 20, position: "sticky", top: 80 }}>
            <h2>Summary</h2>
            <p>
              Server cart total: <strong>{formatBDT(serverTotal)}</strong>
            </p>
            {localTotal > 0 ? (
              <p>
                This-device items: <strong>{formatBDT(localTotal)}</strong>
              </p>
            ) : null}
            <p style={{ fontSize: 13, color: "var(--secondary)" }}>
              Shipping, discounts and tax are calculated at checkout from a
              server quote. Prices are re-verified before you pay.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await applyCoupon({ code: coupon.trim() }).unwrap();
                  toast("Coupon applied", "success");
                } catch {
                  toast("Coupon not valid for this cart", "error");
                }
              }}
              style={{ display: "flex", gap: 8, marginBottom: 16 }}
            >
              <Input label="Coupon code" value={coupon} onChange={(e) => setCoupon(e.target.value)} />
              <Button type="submit" variant="secondary" disabled={couponState.isLoading}>
                Apply
              </Button>
            </form>
            <Link href="/checkout/address">
              <Button size="lg" style={{ width: "100%" }}>
                Proceed to checkout
              </Button>
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}

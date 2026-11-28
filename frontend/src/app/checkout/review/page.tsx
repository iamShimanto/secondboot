"use client";

import Link from "next/link";
import { CheckoutShell, PlaceOrder, QuotePanel, useCheckoutData } from "@/components/checkout-flow";
import { Button, Checkbox, LoadingSkeleton } from "@/components/ui";
import { formatBDT } from "@/lib/format";
import styles from "@/components/checkout-flow.module.css";

export default function CheckoutReviewPage() {
  const { data, save, loaded } = useCheckoutData();
  if (!loaded) return <div className="container" style={{ paddingTop: 24 }}><LoadingSkeleton rows={5} /></div>;
  return (
    <CheckoutShell step="review" title="Review your order">
      <div className={styles.layout}>
        <div>
          <section style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 20, marginBottom: 16 }}>
            <h2>Contact &amp; delivery</h2>
            <p>{data.name} · {data.phone} · {data.email}</p>
            <p>{data.addressLine}, {data.area ? `${data.area}, ` : ""}{data.district}, {data.division} {data.postalCode}</p>
            <p>Delivery: {data.deliveryOption} · Payment: {data.paymentMethod === "cod" ? "Cash on delivery" : data.paymentMethod}</p>
            <Link href="/checkout/address"><Button variant="ghost" size="sm">Edit address</Button></Link>{" "}
            <Link href="/checkout/delivery"><Button variant="ghost" size="sm">Edit delivery</Button></Link>{" "}
            <Link href="/checkout/payment"><Button variant="ghost" size="sm">Edit payment</Button></Link>
          </section>
          <section style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 20, marginBottom: 16 }}>
            <h2>Terms</h2>
            <Checkbox
              label="I accept the terms of sale, return policy and warranty policy (version 2026-11-28)."
              checked={data.acceptedTerms}
              onChange={(e) => save({ acceptedTerms: e.target.checked })}
            />
          </section>
          <PlaceOrder data={data} />
          <p style={{ fontSize: 13, color: "var(--secondary)", marginTop: 12 }}>
            The total is re-verified by the server when you place the order. If
            prices or availability changed, you will be asked to review the
            updated quote before confirming.
          </p>
        </div>
        <QuotePanel data={data} save={save} />
      </div>
    </CheckoutShell>
  );
}

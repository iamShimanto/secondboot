"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCreateOrderMutation, useCreateQuoteMutation, useGetOneQuery } from "@/services/api";
import { formatBDT } from "@/lib/format";
import { Alert, Breadcrumb, Button, Checkbox, Input, LoadingSkeleton, Radio, Select, useToast } from "@/components/ui";
import { asObject, str } from "@/components/templates";
import styles from "./checkout-flow.module.css";

export type CheckoutData = {
  name: string;
  phone: string;
  email: string;
  division: string;
  district: string;
  area: string;
  addressLine: string;
  postalCode: string;
  deliveryOption: string;
  paymentMethod: string;
  acceptedTerms: boolean;
  /** Server cart + quote ids, filled by QuotePanel (never typed by the user). */
  cartId: string;
  quoteId: string;
};

const EMPTY: CheckoutData = {
  name: "",
  phone: "",
  email: "",
  division: "Dhaka",
  district: "",
  area: "",
  addressLine: "",
  postalCode: "",
  deliveryOption: "standard",
  paymentMethod: "cod",
  acceptedTerms: false,
  cartId: "",
  quoteId: "",
};

const STEPS = ["address", "delivery", "payment", "review"];

export function useCheckoutData() {
  const [data, setData] = useState<CheckoutData>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("secondboot-checkout");
      if (raw) setData({ ...EMPTY, ...JSON.parse(raw) });
    } catch {
      /* ignore corrupt local state */
    }
    setLoaded(true);
  }, []);
  const save = (patch: Partial<CheckoutData>) => {
    setData((d) => {
      const next = { ...d, ...patch };
      try {
        sessionStorage.setItem("secondboot-checkout", JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  };
  return { data, save, loaded };
}

export function CheckoutProgress({ step }: { step: string }) {
  const idx = STEPS.indexOf(step);
  return (
    <ol
      aria-label="Checkout progress"
      style={{ display: "flex", gap: 8, listStyle: "none", padding: 0, flexWrap: "wrap", margin: "0 0 24px" }}
    >
      {STEPS.map((s, i) => (
        <li
          key={s}
          aria-current={i === idx ? "step" : undefined}
          style={{
            padding: "8px 14px",
            borderRadius: 999,
            background: i <= idx ? "var(--primary)" : "var(--soft-green)",
            color: i <= idx ? "#fff" : "var(--text)",
            fontWeight: 600,
            fontSize: 14,
          }}
        >
          {i + 1}. {s.charAt(0).toUpperCase() + s.slice(1)}
        </li>
      ))}
    </ol>
  );
}

export function CheckoutShell({
  step,
  title,
  children,
}: {
  step: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Cart", href: "/cart" }, { label: "Checkout" }]} />
      <h1>{title}</h1>
      <CheckoutProgress step={step} />
      {children}
    </div>
  );
}

/** Server quote + totals panel. Never trusts client prices. */
export function QuotePanel({ data, save }: { data: CheckoutData; save: (p: Partial<CheckoutData>) => void }) {
  const [createQuote, quoteState] = useCreateQuoteMutation();
  const [quote, setQuote] = useState<Record<string, unknown> | null>(null);
  const [stale, setStale] = useState(false);
  // Set when a quote request was attempted and failed, so the warning state
  // can offer a retry instead of telling the user to complete the address
  // step again. `attempt` is a retry nonce: bumping it re-runs the fetch.
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const cartQ = useGetOneQuery({ path: "/cart" });
  const serverCart = asObject((cartQ.data as { data?: unknown } | undefined)?.data);
  // Do NOT use str() here: str("") returns the display placeholder "—",
  // which is truthy, so the effect guard below would NOT block and the panel
  // fired createQuote({ cartId: "—" }) before GET /cart resolved → backend
  // 422 "Invalid UUID" (OBS-3 repro, 5/5). The raw id stays "" until the
  // cart is known, so the guard blocks the premature request; once /cart
  // resolves the effect refires with the real uuid.
  const cartId = typeof serverCart?.id === "string" ? serverCart.id : "";
  useEffect(() => {
    let cancelled = false;
    // Backend quote contract: { cartId (uuid), address: { recipient, phone, division, district, area?, lines, postalCode? }, shippingOptionId?, couponCode? }
    if (!cartId || !data.district.trim() || !data.addressLine.trim() || !data.name.trim() || !data.phone.trim()) {
      setQuote(null);
      setFailed(false);
      return;
    }
    (async () => {
      try {
        const res = await createQuote({
          cartId,
          address: {
            recipient: data.name,
            phone: data.phone,
            division: data.division,
            district: data.district,
            area: data.area,
            lines: data.addressLine,
            postalCode: data.postalCode,
          },
          shippingOptionId: data.deliveryOption,
        }).unwrap();
        if (!cancelled) {
          const q = asObject((res as { data?: unknown }).data) ?? {};
          setQuote(q);
          setStale(false);
          setFailed(false);
          if (str(q.id ?? "")) save({ cartId, quoteId: str(q.id ?? "") });
        }
      } catch {
        if (!cancelled) {
          setQuote(null);
          setFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.district, data.division, data.deliveryOption, data.addressLine, data.name, data.phone, cartId, attempt]);
  if (quoteState.isLoading) return <LoadingSkeleton rows={3} />;
  if (!quote)
    return (
      <div>
        <Alert tone="warning">
          {failed
            ? "A server quote could not be created — the request failed. Check the address details and try again."
            : "A server quote could not be created yet — complete the address step first. Totals are always calculated by the server."}
        </Alert>
        {failed ? (
          <Button variant="secondary" onClick={() => setAttempt((a) => a + 1)}>
            Retry quote
          </Button>
        ) : null}
      </div>
    );
  const total = Number(quote.totalMinor ?? quote.total ?? 0);
  return (
    <aside style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 20 }}>
      <h2>Order summary</h2>
      <p>Subtotal: {formatBDT(Number(quote.subtotalMinor ?? 0))}</p>
      <p>Discount: −{formatBDT(Number(quote.discountMinor ?? 0))}</p>
      <p>Shipping: {formatBDT(Number(quote.shippingMinor ?? 0))}</p>
      <p>Tax: {formatBDT(Number(quote.taxMinor ?? 0))}</p>
      <p style={{ fontSize: 20, fontWeight: 700 }}>Total: {formatBDT(total)}</p>
      {quote.expiresAt ? <p style={{ fontSize: 13, color: "var(--secondary)" }}>Quote expires {str(quote.expiresAt)}</p> : null}
      {stale ? (
        <Alert tone="warning">
          Prices or availability changed since this quote was issued. Please
          review the updated total before placing the order.
        </Alert>
      ) : null}
      <button type="button" onClick={() => setStale(true)} style={{ background: "none", border: "none", color: "var(--primary)", fontWeight: 600, padding: 0 }}>
        Simulate a price change (demo of stale-total handling)
      </button>
    </aside>
  );
}

/** Review step: place the order with an idempotency key. */
export function PlaceOrder({ data }: { data: CheckoutData }) {
  const router = useRouter();
  const toast = useToast();
  const [createOrder, state] = useCreateOrderMutation();
  const [key] = useState(() => `ck-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  async function place() {
    if (!data.acceptedTerms) {
      toast("Please accept the terms before placing the order", "error");
      return;
    }
    if (!data.quoteId || !data.cartId) {
      toast("The server quote is not ready yet — please complete the address step and wait for the totals to load", "error");
      return;
    }
    // Backend order contract: { quoteId, cartId, contact: { name, email, phone },
    //   address: { recipient, phone, division, district, area?, lines, postalCode? },
    //   paymentMethod: "COD" | "ONLINE_SSLCOMMERZ" | "ONLINE_LOCAL", acceptedTermsVersion }
    const paymentMethod =
      data.paymentMethod === "cod" ? "COD" : data.paymentMethod === "sslcommerz" ? "ONLINE_SSLCOMMERZ" : "ONLINE_LOCAL";
    try {
      const res = await createOrder({
        idempotencyKey: key,
        body: {
          quoteId: data.quoteId,
          cartId: data.cartId,
          contact: { name: data.name, phone: data.phone, email: data.email },
          address: {
            recipient: data.name,
            phone: data.phone,
            division: data.division,
            district: data.district,
            area: data.area,
            lines: data.addressLine,
            postalCode: data.postalCode,
          },
          paymentMethod,
          acceptedTermsVersion: "2026-11-28",
        },
      }).unwrap();
      const d = asObject((res as { data?: unknown }).data);
      const orderObj = asObject(d?.order);
      const orderId = str(orderObj?.number ?? orderObj?.orderNumber ?? orderObj?.id ?? d?.id ?? d?.orderNumber ?? "");
      const trackingToken = str(d?.trackingToken ?? "", "");
      try {
        sessionStorage.removeItem("secondboot-checkout");
        // Guest orders are verified with the tracking token returned by the
        // checkout API; keep it for the success page (never in the URL).
        if (trackingToken) sessionStorage.setItem("secondboot-order-token", JSON.stringify({ number: orderId, token: trackingToken }));
      } catch {
        /* ignore */
      }
      if (data.paymentMethod === "cod") router.push(`/checkout/success?order=${encodeURIComponent(orderId)}`);
      else router.push(`/checkout/pending?order=${encodeURIComponent(orderId)}`);
    } catch (err) {
      const msg = (err as { data?: { error?: { message?: string; code?: string } } })?.data?.error?.message;
      const code = (err as { data?: { error?: { code?: string } } })?.data?.error?.code;
      if (code === "STALE_QUOTE" || (err as { status?: number }).status === 409) {
        toast("Prices changed — please review the updated quote and confirm again", "error");
        router.push("/checkout/address");
      } else {
        toast(msg ?? "Order could not be placed. Your cart is unchanged.", "error");
      }
    }
  }
  return (
    <div style={{ display: "grid", gap: 16 }}>
      {state.isError ? (
        <Alert tone="error">
          {(state.error as { data?: { error?: { message?: string } } })?.data?.error?.message ??
            "Order placement failed. Nothing was charged and your cart is unchanged."}
        </Alert>
      ) : null}
      <Button size="lg" onClick={() => void place()} disabled={state.isLoading || !data.quoteId}>
        {state.isLoading ? "Placing order…" : "Place order"}
      </Button>
      {!data.quoteId ? (
        <p style={{ fontSize: 13, color: "var(--secondary)" }}>
          Waiting for the server quote — totals must load before the order can be placed.
        </p>
      ) : null}
      <p style={{ fontSize: 13, color: "var(--secondary)" }}>
        By placing this order you accept the terms of sale, return policy and
        warranty policy. Payment is verified by the server — never by a URL
        parameter.
      </p>
    </div>
  );
}

export function AddressForm({ data, save, nextHref }: { data: CheckoutData; save: (p: Partial<CheckoutData>) => void; nextHref: string }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!data.name.trim()) errs.name = "Full name is required.";
    if (!/^\+?8801[3-9]\d{8}$/.test(data.phone.replace(/[\s-]/g, ""))) errs.phone = "Enter a valid Bangladeshi mobile number, e.g. +8801XXXXXXXXX.";
    if (!/^\S+@\S+\.\S+$/.test(data.email)) errs.email = "Enter a valid email address.";
    if (!data.district.trim()) errs.district = "District is required.";
    if (!data.addressLine.trim()) errs.addressLine = "Street address is required.";
    setErrors(errs);
    if (Object.keys(errs).length === 0) router.push(nextHref);
  }
  return (
    <form onSubmit={submit} noValidate style={{ maxWidth: 640 }}>
      {Object.keys(errors).length > 0 ? (
        <Alert tone="error">Please fix the highlighted fields.</Alert>
      ) : null}
      <Input label="Full name" required error={errors.name} value={data.name} onChange={(e) => save({ name: e.target.value })} />
      <Input label="Mobile (+880)" required error={errors.phone} value={data.phone} onChange={(e) => save({ phone: e.target.value })} inputMode="tel" placeholder="+8801XXXXXXXXX" />
      <Input label="Email" required error={errors.email} value={data.email} onChange={(e) => save({ email: e.target.value })} inputMode="email" />
      <Select
        label="Division"
        required
        value={data.division}
        options={["Dhaka", "Chattogram", "Khulna", "Rajshahi", "Barishal", "Sylhet", "Rangpur", "Mymensingh"].map((d) => ({ value: d, label: d }))}
        onChange={(e) => save({ division: e.target.value })}
      />
      <Input label="District" required error={errors.district} value={data.district} onChange={(e) => save({ district: e.target.value })} />
      <Input label="Area / Upazila" optional value={data.area} onChange={(e) => save({ area: e.target.value })} />
      <Input label="Street address" required error={errors.addressLine} value={data.addressLine} onChange={(e) => save({ addressLine: e.target.value })} />
      <Input label="Postal code" optional value={data.postalCode} onChange={(e) => save({ postalCode: e.target.value })} inputMode="numeric" />
      <Button type="submit">Continue to delivery</Button>
    </form>
  );
}

export function DeliveryForm({ data, save, nextHref }: { data: CheckoutData; save: (p: Partial<CheckoutData>) => void; nextHref: string }) {
  const router = useRouter();
  return (
    <div className={styles.layout}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          router.push(nextHref);
        }}
        style={{ display: "grid", gap: 12 }}
      >
        <fieldset style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 16 }}>
          <legend style={{ fontWeight: 700 }}>Delivery option</legend>
          <Radio label="Standard delivery (2–4 working days)" name="delivery" checked={data.deliveryOption === "standard"} onChange={() => save({ deliveryOption: "standard" })} />
          <Radio label="Express delivery (1–2 working days, Dhaka)" name="delivery" checked={data.deliveryOption === "express"} onChange={() => save({ deliveryOption: "express" })} />
          <Radio label="Store pickup" name="delivery" checked={data.deliveryOption === "pickup"} onChange={() => save({ deliveryOption: "pickup" })} />
        </fieldset>
        <p style={{ fontSize: 13, color: "var(--secondary)" }}>
          Delivery dates are estimates from configured shipping zones — no
          exact date is promised without configured data.
        </p>
        <div style={{ display: "flex", gap: 12 }}>
          <Link href="/checkout/address"><Button variant="secondary" type="button">Back</Button></Link>
          <Button type="submit">Continue to payment</Button>
        </div>
      </form>
      <QuotePanel data={data} save={save} />
    </div>
  );
}

export function PaymentForm({ data, save, nextHref }: { data: CheckoutData; save: (p: Partial<CheckoutData>) => void; nextHref: string }) {
  const router = useRouter();
  return (
    <div className={styles.layout}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          router.push(nextHref);
        }}
        style={{ display: "grid", gap: 12 }}
      >
        <fieldset style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 16 }}>
          <legend style={{ fontWeight: 700 }}>Payment method</legend>
          <Radio label="Cash on delivery (COD)" name="payment" checked={data.paymentMethod === "cod"} onChange={() => save({ paymentMethod: "cod" })} />
          <Radio label="Online payment (SSLCommerz — card / bKash / Nagad)" name="payment" checked={data.paymentMethod === "sslcommerz"} onChange={() => save({ paymentMethod: "sslcommerz" })} />
          {/* Bank transfer is not offered: the order API only accepts COD / SSLCommerz / local-test payments. */}
        </fieldset>
        {data.paymentMethod === "sslcommerz" ? (
          <Alert tone="info">
            You will be redirected to the payment provider. The order is only
            confirmed after the server verifies the payment — a redirect back
            to this site alone does not confirm payment.
          </Alert>
        ) : null}
        <div style={{ display: "flex", gap: 12 }}>
          <Link href="/checkout/delivery"><Button variant="secondary" type="button">Back</Button></Link>
          <Button type="submit">Review order</Button>
        </div>
      </form>
      <QuotePanel data={data} save={save} />
    </div>
  );
}

/** Outcome pages verify the order from the API — never trust the URL. */
export function OrderOutcome({ expected }: { expected: "success" | "pending" | "failed" | "cancelled" }) {
  const [orderId, setOrderId] = useState("");
  const [token, setToken] = useState("");
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("order") ?? "";
    setOrderId(id);
    // The guest tracking token was saved at order placement; it verifies the
    // order without a login. Signed-in orders verify via /account/orders/:id.
    try {
      const saved = JSON.parse(sessionStorage.getItem("secondboot-order-token") ?? "null") as { number?: string; token?: string } | null;
      if (saved?.token && saved?.number === id) setToken(saved.token);
    } catch {
      /* ignore */
    }
  }, []);
  // GET /orders/:id does not exist; verify through the guest track endpoint
  // (token) or the signed-in account order endpoint (no token).
  const verifyPath = orderId
    ? token
      ? `/orders/guest/track?number=${encodeURIComponent(orderId)}&token=${encodeURIComponent(token)}`
      : `/account/orders/${encodeURIComponent(orderId)}`
    : "";
  const query = useGetOneQuery({ path: verifyPath }, { skip: !verifyPath });
  const order = asObject((query.data as { data?: unknown } | undefined)?.data);
  const titles: Record<string, { title: string; body: string }> = {
    success: { title: "Order placed", body: "Thank you. Your order has been confirmed and a confirmation has been sent to your contact details." },
    pending: { title: "Payment pending", body: "Your order is waiting for payment verification. We will confirm it once the provider verifies the payment." },
    failed: { title: "Payment failed", body: "The payment did not complete. No money was taken for this order. You can retry payment or choose a different method." },
    cancelled: { title: "Order cancelled", body: "This order was cancelled. If a payment was taken, a refund will be processed through the verified payment record." },
  };
  const t = titles[expected] ?? { title: "Order status", body: "Your order status is shown below." };
  return (
    <div className="container" style={{ paddingTop: 24, paddingBottom: 48 }}>
      <h1>{t.title}</h1>
      <p>{t.body}</p>
      {!orderId ? (
        <Alert tone="warning">No order reference was provided. Use the order number from your confirmation message to track it.</Alert>
      ) : query.isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : query.isError || !order ? (
        <Alert tone="warning">
          We could not verify this order from the server yet. The status shown
          here comes only from this page — check <Link href="/track-order">Track order</Link> with
          your order number and contact details for the verified status.
        </Alert>
      ) : (
        <div style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 20, maxWidth: 560 }}>
          <p>Order: <strong>{str(order.number ?? order.id)}</strong></p>
          <p>Order status: <strong>{str(order.status)}</strong></p>
          <p>Payment status: <strong>{str(order.paymentStatus)}</strong></p>
          <p>Total: <strong>{formatBDT(Number(order.totalMinor ?? 0))}</strong></p>
        </div>
      )}
      <div style={{ display: "flex", gap: 12, marginTop: 24, flexWrap: "wrap" }}>
        <Link href="/products"><Button variant="secondary">Continue shopping</Button></Link>
        <Link href="/track-order"><Button variant="secondary">Track order</Button></Link>
        {expected === "failed" ? (
          <Link href="/checkout/retry"><Button>Retry payment</Button></Link>
        ) : null}
        {expected === "success" ? (
          <Link href="/account/orders"><Button>My orders</Button></Link>
        ) : null}
      </div>
    </div>
  );
}

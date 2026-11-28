"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSelector } from "react-redux";
import type { RootState } from "@/store";
import { useGetListQuery, useGetOneQuery, useMutateMutation } from "@/services/api";
import { formatBDT, formatDhakaDate } from "@/lib/format";
import {
  Alert,
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingSkeleton,
  Select,
  StatusBadge,
  Textarea,
  useToast,
} from "@/components/ui";
import { asArray, asObject, str } from "@/components/templates";
import { ProductCard } from "@/components/product-card";
import type { Product } from "@/lib/types";

/* ---------- Account overview ---------- */
export function AccountOverview() {
  const me = useGetOneQuery({ path: "/auth/me" });
  const orders = useGetListQuery({ path: "/account/orders", limit: 3 });
  const user = asObject((me.data as { data?: unknown } | undefined)?.data);
  const items = asArray((orders.data as { data?: unknown } | undefined)?.data);
  return (
    <div>
      <h1>My account</h1>
      {me.isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : me.isError ? (
        <ErrorState message="Your profile could not be loaded." onRetry={() => me.refetch()} />
      ) : (
        <p>
          Signed in as <strong>{str(user?.name ?? user?.email)}</strong>
          {user?.emailVerified === false ? (
            <>
              {" "}· email not verified — <Link href="/verify-email">verify now</Link>
            </>
          ) : null}
        </p>
      )}
      <h2>Recent orders</h2>
      {orders.isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : items.length === 0 ? (
        <EmptyState title="No orders yet" body="Your orders will appear here once you place one." action={<a href="/products"><Button>Browse products</Button></a>} />
      ) : (
        <ul>
          {items.slice(0, 3).map((o) => (
            <li key={str(o.id)}>
              <Link href={`/account/orders/${str(o.id)}`}>Order {str(o.number ?? o.id)}</Link> —{" "}
              <StatusBadge status={str(o.status)} /> · {formatBDT(Number(o.totalMinor ?? 0))} ·{" "}
              {formatDhakaDate(str(o.createdAt, ""))}
            </li>
          ))}
        </ul>
      )}
      <p><Link href="/account/orders">View all orders →</Link></p>
    </div>
  );
}

/* ---------- Generic owned-record detail ---------- */
export function AccountRecordDetail({ title, endpoint, extra }: { title: string; endpoint: string; extra?: React.ReactNode }) {
  const q = useGetOneQuery({ path: endpoint });
  const item = asObject((q.data as { data?: unknown } | undefined)?.data);
  return (
    <div>
      <h1>{title}</h1>
      {q.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : q.isError ? (
        <ErrorState message="This record could not be loaded. It may not exist or may belong to another account." onRetry={() => q.refetch()} />
      ) : !item ? (
        <EmptyState title="Not found" body="This record does not exist for your account." />
      ) : (
        <>
          <p>Status: <StatusBadge status={str(item.status ?? asObject(item.order)?.status, "unknown")} /></p>
          <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12, background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 20 }}>
            {Object.entries(item)
              .filter(([, v]) => v !== null && typeof v !== "object")
              .slice(0, 24)
              .map(([k, v]) => (
                <div key={k}>
                  <dt style={{ fontSize: 13, color: "var(--secondary)" }}>{k}</dt>
                  <dd style={{ margin: 0, fontWeight: 600 }}>
                    {k.toLowerCase().includes("minor") || k.toLowerCase().includes("amount")
                      ? formatBDT(Number(v ?? 0))
                      : k.toLowerCase().includes("at")
                        ? formatDhakaDate(str(v, ""))
                        : str(v)}
                  </dd>
                </div>
              ))}
          </dl>
          {Array.isArray(item.timeline) ? (
            <div style={{ marginTop: 16 }}>
              <h2 style={{ fontSize: 16, marginBottom: 8 }}>Timeline</h2>
              <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 8 }}>
                {(item.timeline as { label?: string; at?: string }[]).map((t, i) => (
                  <li key={i} style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, padding: 12 }}>
                    {str(t.label, "")}{t.at ? ` \u00b7 ${formatDhakaDate(str(t.at, ""))}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {asObject(item.order) ? (
            <div style={{ marginTop: 16 }}>
              <h2 style={{ fontSize: 16, marginBottom: 8 }}>Order</h2>
              <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12, background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 20 }}>
                {Object.entries(asObject(item.order)!)
                  .filter(([, v]) => v !== null && typeof v !== "object")
                  .slice(0, 24)
                  .map(([k, v]) => (
                    <div key={k}>
                      <dt style={{ fontSize: 13, color: "var(--secondary)" }}>{k}</dt>
                      <dd style={{ margin: 0, fontWeight: 600 }}>
                        {k.toLowerCase().includes("minor") || k.toLowerCase().includes("amount")
                          ? formatBDT(Number(v ?? 0))
                          : k.toLowerCase().includes("at")
                            ? formatDhakaDate(str(v, ""))
                            : str(v)}
                      </dd>
                    </div>
                  ))}
              </dl>
            </div>
          ) : null}
          {extra}
        </>
      )}
    </div>
  );
}

/* ---------- Generic owned request form ---------- */
export function AccountRequestForm({
  title,
  intro,
  endpoint,
  fields,
  successHref,
}: {
  title: string;
  intro?: string;
  endpoint: string;
  fields: { name: string; label: string; type?: "text" | "number" | "textarea" | "select"; options?: { value: string; label: string }[]; required?: boolean; help?: string }[];
  successHref: string;
}) {
  const toast = useToast();
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [mutate, state] = useMutateMutation();
  const [done, setDone] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    for (const f of fields) if (f.required && !values[f.name]?.trim()) errs[f.name] = `${f.label} is required.`;
    setErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      await mutate({ path: endpoint, method: "POST", body: values }).unwrap();
      setDone(true);
      toast("Request submitted", "success");
    } catch (err) {
      toast((err as { data?: { error?: { message?: string } } })?.data?.error?.message ?? "Could not submit the request.", "error");
    }
  }
  if (done)
    return (
      <div>
        <h1>{title}</h1>
        <Alert tone="success">Your request was submitted. You can track its progress from the list page.</Alert>
        <Link href={successHref}><Button>Back to list</Button></Link>
      </div>
    );
  return (
    <div>
      <h1>{title}</h1>
      {intro ? <p style={{ color: "var(--secondary)" }}>{intro}</p> : null}
      <form onSubmit={submit} noValidate style={{ maxWidth: 640 }}>
        {fields.map((f) =>
          f.type === "textarea" ? (
            <Textarea key={f.name} label={f.label} help={f.help} required={f.required} error={errors[f.name]} value={values[f.name] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} />
          ) : f.type === "select" ? (
            <Select key={f.name} label={f.label} help={f.help} required={f.required} error={errors[f.name]} value={values[f.name] ?? ""} options={f.options ?? []} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} />
          ) : (
            <Input key={f.name} label={f.label} help={f.help} required={f.required} error={errors[f.name]} type={f.type === "number" ? "number" : "text"} value={values[f.name] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} />
          ),
        )}
        <Button type="submit" disabled={state.isLoading}>{state.isLoading ? "Submitting…" : "Submit"}</Button>
      </form>
    </div>
  );
}

/* ---------- Profile ---------- */
export function ProfileSection() {
  const q = useGetOneQuery({ path: "/account/profile" });
  const user = asObject((q.data as { data?: unknown } | undefined)?.data);
  const [mutate, state] = useMutateMutation();
  const toast = useToast();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (user && !ready) {
      setName(str(user.name, ""));
      setPhone(str(user.phone, ""));
      setReady(true);
    }
  }, [user, ready]);
  if (q.isLoading) return <LoadingSkeleton rows={4} />;
  if (q.isError) return <ErrorState message="Your profile could not be loaded." onRetry={() => q.refetch()} />;
  return (
    <div>
      <h1>Profile</h1>
      <p>Email: <strong>{str(user?.email)}</strong> {user?.emailVerified ? "(verified)" : "(not verified — "}<Link href="/verify-email">verify</Link>{user?.emailVerified ? "" : ")"}</p>
      <form
        style={{ maxWidth: 560 }}
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await mutate({ path: "/account/profile", method: "PATCH", body: { name, phone } }).unwrap();
            toast("Profile saved. Email changes require re-verification.", "success");
          } catch {
            toast("Could not save your profile.", "error");
          }
        }}
      >
        <Input label="Full name" required value={name} onChange={(e) => setName(e.target.value)} />
        <Input label="Mobile (+880)" required value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
        <Button type="submit" disabled={state.isLoading}>Save profile</Button>
      </form>
    </div>
  );
}

/* ---------- Security ---------- */
export function SecuritySection() {
  const toast = useToast();
  const [mutate, state] = useMutateMutation();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  return (
    <div>
      <h1>Security</h1>
      <section style={{ maxWidth: 560, marginBottom: 32 }}>
        <h2>Change password</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await mutate({ path: "/auth/change-password", method: "POST", body: { currentPassword: current, newPassword: next } }).unwrap();
              toast("Password changed — other sessions were revoked", "success");
              setCurrent("");
              setNext("");
            } catch {
              toast("Current password is incorrect.", "error");
            }
          }}
        >
          <Input label="Current password" required type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
          <Input label="New password" required type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
          <Button type="submit" disabled={state.isLoading}>Change password</Button>
        </form>
      </section>
      <section style={{ maxWidth: 560 }}>
        <h2>Two-factor authentication</h2>
        <p>Staff accounts must use MFA. Customers are encouraged to enable it.</p>
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              const res = await mutate({ path: "/auth/mfa/enroll", method: "POST", body: {} }).unwrap();
              setMfaSecret(str(asObject((res as { data?: unknown }).data)?.secret ?? asObject((res as { data?: unknown }).data)?.otpauthUrl, ""));
              toast("Scan the code with your authenticator app, then confirm below", "info");
            } catch {
              toast("MFA enrolment could not be started.", "error");
            }
          }}
        >
          Enrol authenticator app
        </Button>
        {mfaSecret ? (
          <form
            style={{ marginTop: 16 }}
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await mutate({ path: "/auth/mfa/confirm", method: "POST", body: { code: mfaCode } }).unwrap();
                toast("MFA enabled — save your recovery codes", "success");
              } catch {
                toast("That code is incorrect.", "error");
              }
            }}
          >
            <p style={{ wordBreak: "break-all" }}>Setup: {mfaSecret}</p>
            <Input label="6-digit code" required value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} inputMode="numeric" />
            <Button type="submit">Confirm MFA</Button>
          </form>
        ) : null}
      </section>
    </div>
  );
}

/* ---------- Sessions ---------- */
export function SessionsSection() {
  const q = useGetListQuery({ path: "/account/sessions" });
  const [mutate] = useMutateMutation();
  const toast = useToast();
  const items = asArray((q.data as { data?: unknown } | undefined)?.data);
  return (
    <div>
      <h1>Sessions</h1>
      <p style={{ color: "var(--secondary)" }}>Devices signed in to your account. Revoking a session signs that device out immediately.</p>
      {q.isLoading ? <LoadingSkeleton rows={3} /> : q.isError ? (
        <ErrorState message="Sessions could not be loaded." onRetry={() => q.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title="No other sessions" body="Only this device is signed in." />
      ) : (
        <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 12 }}>
          {items.map((s) => (
            <li key={str(s.id)} style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 16, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ flex: 1 }}>
                {str(s.device ?? s.userAgent ?? "Unknown device")} · {str(s.ipAddress ?? s.ip ?? "")} · last active {formatDhakaDate(str(s.lastSeenAt ?? s.lastActiveAt ?? s.createdAt, ""))}
                {s.current ? " · This device" : ""}
              </span>
              {!s.current ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    try {
                      await mutate({ path: `/auth/sessions/${str(s.id)}`, method: "DELETE" }).unwrap();
                      toast("Session revoked", "success");
                      void q.refetch();
                    } catch {
                      toast("Could not revoke that session.", "error");
                    }
                  }}
                >
                  Revoke
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- Address form (new / edit) ---------- */
export function AddressFormSection({ id }: { id?: string }) {
  const isEdit = !!id;
  const q = useGetOneQuery({ path: `/account/addresses/${id}` }, { skip: !isEdit });
  const loaded = asObject((q.data as { data?: unknown } | undefined)?.data);
  const [mutate, state] = useMutateMutation();
  const toast = useToast();
  const [v, setV] = useState<Record<string, string>>({
    recipient: "", phone: "", division: "Dhaka", district: "", area: "", addressLine: "", postalCode: "", isDefault: "false",
  });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (loaded && !ready) {
      const next: Record<string, string> = {};
      for (const k of Object.keys(v)) next[k] = loaded[k] === undefined || loaded[k] === null ? "" : String(loaded[k]);
      setV(next);
      setReady(true);
    }
  }, [loaded, ready]);
  const set = (k: string) => (e: { target: { value: string } }) => setV((prev) => ({ ...prev, [k]: e.target.value }));
  return (
    <div>
      <h1>{isEdit ? "Edit address" : "New address"}</h1>
      {isEdit && q.isLoading ? <LoadingSkeleton rows={5} /> : (
        <form
          style={{ maxWidth: 640 }}
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await mutate({
                path: isEdit ? `/account/addresses/${id}` : "/account/addresses",
                method: isEdit ? "PATCH" : "POST",
                body: { ...v, isDefault: v.isDefault === "true" },
              }).unwrap();
              toast("Address saved", "success");
              window.location.href = "/account/addresses";
            } catch {
              toast("Could not save the address.", "error");
            }
          }}
        >
          <Input label="Recipient name" required value={v.recipient} onChange={set("recipient")} />
          <Input label="Phone (+880)" required value={v.phone} onChange={set("phone")} inputMode="tel" />
          <Select label="Division" required value={v.division} options={["Dhaka", "Chattogram", "Khulna", "Rajshahi", "Barishal", "Sylhet", "Rangpur", "Mymensingh"].map((d) => ({ value: d, label: d }))} onChange={set("division")} />
          <Input label="District" required value={v.district} onChange={set("district")} />
          <Input label="Area / Upazila" optional value={v.area} onChange={set("area")} />
          <Input label="Street address" required value={v.addressLine} onChange={set("addressLine")} />
          <Input label="Postal code" optional value={v.postalCode} onChange={set("postalCode")} inputMode="numeric" />
          <Select label="Default address" value={v.isDefault} options={[{ value: "true", label: "Yes" }, { value: "false", label: "No" }]} onChange={set("isDefault")} />
          <Button type="submit" disabled={state.isLoading}>Save address</Button>
        </form>
      )}
    </div>
  );
}

/* ---------- Preferences ---------- */
export function PreferencesSection() {
  const q = useGetOneQuery({ path: "/account/preferences" });
  const prefs = asObject((q.data as { data?: unknown } | undefined)?.data);
  const [mutate, state] = useMutateMutation();
  const toast = useToast();
  const [marketing, setMarketing] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (prefs && !ready) {
      setMarketing(prefs.marketingOptIn === true);
      setReady(true);
    }
  }, [prefs, ready]);
  if (q.isLoading) return <LoadingSkeleton rows={3} />;
  if (q.isError) return <ErrorState message="Preferences could not be loaded." onRetry={() => q.refetch()} />;
  return (
    <div>
      <h1>Preferences</h1>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await mutate({ path: "/account/preferences", method: "PATCH", body: { marketingOptIn: marketing } }).unwrap();
            toast("Preferences saved", "success");
          } catch {
            toast("Could not save preferences.", "error");
          }
        }}
      >
        <label style={{ display: "flex", gap: 10, alignItems: "center", minHeight: 44 }}>
          <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} style={{ width: 20, height: 20 }} />
          Marketing emails and offers (transactional order messages are always sent)
        </label>
        <Button type="submit" disabled={state.isLoading}>Save preferences</Button>
      </form>
    </div>
  );
}

/* ---------- Notifications ---------- */
export function NotificationsSection() {
  const q = useGetListQuery({ path: "/account/notifications" });
  const items = asArray((q.data as { data?: unknown } | undefined)?.data);
  return (
    <div>
      <h1>Notifications</h1>
      {q.isLoading ? <LoadingSkeleton rows={4} /> : q.isError ? (
        <ErrorState message="Notifications could not be loaded." onRetry={() => q.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title="No notifications" body="Order, shipment, return and ticket updates will appear here." />
      ) : (
        <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 12 }}>
          {items.map((n) => (
            <li key={str(n.id)} style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 16 }}>
              <strong>{str(n.title ?? n.type)}</strong>
              <p style={{ margin: "4px 0" }}>{str(n.body ?? n.message)}</p>
              <span style={{ fontSize: 13, color: "var(--secondary)" }}>{formatDhakaDate(str(n.createdAt, ""))}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- Wishlist ---------- */
export function WishlistSection() {
  const q = useGetListQuery({ path: "/account/wishlist" });
  const items = asArray((q.data as { data?: unknown } | undefined)?.data);
  const products = items.map((i) => (asObject(i.product) ?? i) as unknown as Product);
  return (
    <div>
      <h1>Wishlist</h1>
      {q.isLoading ? <LoadingSkeleton rows={4} /> : q.isError ? (
        <ErrorState message="Your wishlist could not be loaded." onRetry={() => q.refetch()} />
      ) : products.length === 0 ? (
        <EmptyState title="Your wishlist is empty" body="Save devices you like from product pages." action={<a href="/products"><Button>Browse products</Button></a>} />
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 16 }}>
          {products.map((p) => <ProductCard key={p.id ?? p.slug} product={p} />)}
        </div>
      )}
    </div>
  );
}

/* ---------- Recently viewed (local only, privacy-aware) ---------- */
export function RecentlyViewedSection() {
  const recent = useSelector((s: RootState) => s.recentlyViewed);
  return (
    <div>
      <h1>Recently viewed</h1>
      <p style={{ color: "var(--secondary)" }}>Stored only on this device. Clearing your browser data clears this list.</p>
      {recent.length === 0 ? (
        <EmptyState title="Nothing viewed yet" body="Devices you open will appear here." action={<a href="/products"><Button>Browse products</Button></a>} />
      ) : (
        <ul>
          {recent.map((r) => (
            <li key={r.slug}>
              <Link href={`/products/${r.slug}`}>{r.name}</Link> · viewed {formatDhakaDate(r.viewedAt)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- Privacy ---------- */
export function PrivacySection() {
  const toast = useToast();
  const [mutate, state] = useMutateMutation();
  return (
    <div>
      <h1>Privacy</h1>
      <section style={{ marginBottom: 24 }}>
        <h2>Export my data</h2>
        <p>Request a copy of the personal data held about your account. Financial records are retained as required by law.</p>
        <Button
          variant="secondary"
          disabled={state.isLoading}
          onClick={async () => {
            try {
              await mutate({ path: "/account/privacy/export", method: "POST", body: {} }).unwrap();
              toast("Export requested — you will be notified when it is ready", "success");
            } catch {
              toast("Export could not be requested.", "error");
            }
          }}
        >
          Request data export
        </Button>
      </section>
      <section>
        <h2>Delete my account</h2>
        <p>Deletion removes your profile and marketing data. Order, invoice and financial records are kept for the legally required retention period, anonymised where possible.</p>
        <Button
          variant="danger"
          disabled={state.isLoading}
          onClick={async () => {
            if (!window.confirm("Delete your account? This cannot be undone. Orders already placed remain on record for legal retention.")) return;
            try {
              await mutate({ path: "/account/privacy/delete", method: "POST", body: { reason: "Customer requested deletion" } }).unwrap();
              toast("Deletion request submitted", "success");
            } catch {
              toast("Deletion could not be requested.", "error");
            }
          }}
        >
          Request account deletion
        </Button>
      </section>
    </div>
  );
}

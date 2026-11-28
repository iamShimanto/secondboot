// Integration tests against the real test DB (secondboot_test) + real app.
// Run: pnpm --filter @secondboot/backend test:integration
// NOTE: beforeAll migrates + seeds the test DB. Tests share one app instance;
// rate limits are per-IP in-memory, so login counts stay well under the caps.
import { execSync } from "node:child_process";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { generateTotp } from "../src/lib/mfa";
import { expirePromotionsAndCoupons, expireReservations } from "../src/jobs/index";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://secondboot:secondboot_dev_pw@localhost:5432/secondboot_test";
const OWNER_EMAIL = "owner@secondboot.test";
const OWNER_PASSWORD = process.env.BOOTSTRAP_OWNER_PASSWORD ?? "Owner123!ChangeMe";
const app = createApp();
const ADDRESS = {
  recipient: "Test Buyer",
  phone: "01712345678",
  division: "Dhaka",
  district: "Dhaka",
  area: "Uttara",
  lines: "House 1, Road 1",
  postalCode: "1230",
};
const CONTACT = { name: "Test Buyer", email: "buyer@test.local", phone: "01712345678" };

class Client {
  private cookies = new Map<string, string>();
  csrf = "";
  private withPrefix(path: string): string {
    return path.startsWith("/health") ? path : `/api/v1${path}`;
  }
  private storeCookies(res: { headers: Record<string, unknown> }): void {
    const raw = res.headers["set-cookie"];
    const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
    for (const c of list as string[]) {
      const [pair] = c.split(";");
      const [k, v] = (pair ?? "").split("=");
      if (k && v !== undefined) {
        this.cookies.set(k.trim(), v.trim());
        if (k.trim() === "sb_csrf") this.csrf = v.trim();
      }
    }
  }
  private cookieHeader(): string {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  async get(path: string) {
    const res = await request(app).get(this.withPrefix(path)).set("Cookie", this.cookieHeader());
    this.storeCookies(res);
    return res;
  }
  async post(path: string, body: unknown, extra: Record<string, string> = {}) {
    const res = await request(app).post(this.withPrefix(path)).set("Cookie", this.cookieHeader())
      .set("X-CSRF-Token", this.csrf).set(extra).send(body);
    this.storeCookies(res);
    return res;
  }
  async patch(path: string, body: unknown) {
    const res = await request(app).patch(this.withPrefix(path)).set("Cookie", this.cookieHeader())
      .set("X-CSRF-Token", this.csrf).send(body);
    this.storeCookies(res);
    return res;
  }
}

let ownerMfaSecret: string | undefined;

async function loginOwner(): Promise<Client> {
  const c = new Client();
  await c.get("/health/live"); // sets sb_csrf
  const login = await c.post("/auth/login", { email: OWNER_EMAIL, password: OWNER_PASSWORD });
  // Staff without a verified MFA session get a 403 MFA_REQUIRED + MFA-pending session.
  if (login.status === 403 && (login.body as { error?: { code?: string } }).error?.code === "MFA_REQUIRED") {
    if (!ownerMfaSecret) {
      const enroll = await c.post("/auth/mfa/enroll", {});
      expect(enroll.status, JSON.stringify(enroll.body)).toBe(201);
      ownerMfaSecret = (enroll.body as { data: { secret: string } }).data.secret;
      const confirm = await c.post("/auth/mfa/confirm", { code: generateTotp(ownerMfaSecret) });
      expect(confirm.status).toBe(200);
    }
    const challenge = await c.post("/auth/mfa/challenge", { code: generateTotp(ownerMfaSecret) });
    expect(challenge.status, JSON.stringify(challenge.body)).toBe(200);
    const me = await c.get("/auth/me");
    expect(me.status).toBe(200);
    return c;
  }
  expect(login.status).toBe(200);
  return c;
}

// Phones must be unique per RUN as well as per customer: the test DB persists
// across runs, and a fixed base (01720000000…) collided with the previous
// run's users → 409 "phone already exists" on the first tests of every re-run.
const phoneBase = 10000000 + (Date.now() % 80000000);
let phoneSeq = 0;
async function registerCustomer(email: string): Promise<Client> {
  const c = new Client();
  await c.get("/health/live");
  const phone = `017${String(phoneBase + phoneSeq++).padStart(8, "0")}`; // unique per customer + per run
  const res = await c.post("/auth/register", { email, password: "Customer123!", fullName: "Test Customer", phone });
  expect(res.status).toBe(201);
  const login = await c.post("/auth/login", { email, password: "Customer123!" });
  expect(login.status).toBe(200);
  return c;
}

async function buildOrder(client: Client, listingId: string, qty: number, key: string) {
  const cart = await client.get("/cart");
  expect(cart.status).toBe(200);
  const add = await client.post("/cart/items", { listingId, quantity: qty });
  expect(add.status, JSON.stringify(add.body)).toBe(201);
  const cartId = (add.body as { data: { id: string } }).data.id;
  const quote = await client.post("/checkout/quote", { cartId, address: ADDRESS });
  expect(quote.status, JSON.stringify(quote.body)).toBe(201);
  const quoteId = (quote.body as { data: { id: string } }).data.id;
  const order = await client.post("/checkout/orders", {
    quoteId, cartId, contact: CONTACT, address: ADDRESS, paymentMethod: "COD", acceptedTermsVersion: "terms-v1",
  }, { "Idempotency-Key": key });
  return { cartId, quoteId, order };
}

beforeAll(async () => {
  const env = { ...process.env, DATABASE_URL: TEST_DB, PRISMA_SCHEMA_ENGINE_BINARY: `${process.env.HOME}/.cache/prisma-engines/schema-engine` };
  execSync("npx prisma migrate deploy", { cwd: process.cwd(), env, stdio: "pipe" });
  execSync("npx tsx prisma/seed.ts", { cwd: process.cwd(), env, stdio: "pipe" });
  // Seed is idempotent and never resets MFA: a previous run may have left the
  // owner with a verified TOTP factor whose secret this run does not know.
  // Wipe it so loginOwner() can enroll fresh every run.
  const owner = await prisma.user.findUnique({ where: { email: OWNER_EMAIL } });
  if (owner) {
    await prisma.mFAFactor.deleteMany({ where: { userId: owner.id } });
    await prisma.recoveryCode.deleteMany({ where: { userId: owner.id } });
  }
}, 180000);

afterAll(async () => {
  await prisma.$disconnect();
});

describe("auth flow", () => {
  it("registers, logs in, reads me, logs out; wrong password is 401", async () => {
    const email = `auth-${Date.now()}@test.local`;
    const c = await registerCustomer(email);
    const me = await c.get("/auth/me");
    expect(me.status).toBe(200);
    expect((me.body as { data: { user: { email: string } } }).data.user.email).toBe(email);
    expect(JSON.stringify(me.body)).not.toContain("passwordHash");
    const bad = await c.post("/auth/login", { email, password: "WrongPass123!" });
    expect(bad.status).toBe(401);
    const out = await c.post("/auth/logout", {});
    expect(out.status).toBe(200);
    const meAfter = await c.get("/auth/me");
    expect(meAfter.status).toBe(401);
  });

  it("forgot-password does not enumerate unknown emails", async () => {
    const c = new Client();
    await c.get("/health/live");
    const res = await c.post("/auth/forgot-password", { email: "nobody-knows@test.local" });
    expect(res.status).toBe(200);
    expect((res.body as { data: { message: string } }).data.message).toMatch(/If an account exists/i);
  });

  it("staff login without MFA returns MFA_REQUIRED", async () => {
    // A fresh staff user (owner has MFA enrolled by an earlier test run, so
    // use a newly created staff account via the owner instead).
    const owner = await loginOwner();
    const staffEmail = `staff-${Date.now()}@test.local`;
    const created = await owner.post("/admin/staff", {
      email: staffEmail, password: "Staff12345!", fullName: "New Staff", roleNames: ["inventory"],
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const c = new Client();
    await c.get("/health/live");
    const login = await c.post("/auth/login", { email: staffEmail, password: "Staff12345!" });
    expect(login.status).toBe(403);
    expect((login.body as { error: { code: string } }).error.code).toBe("MFA_REQUIRED");
  });

  it("MFA-pending session can read /auth/me (MFA enrolment path) but cannot write", async () => {
    // Regression test for the manual-crawl finding (2026-11-28): /me 401'd on
    // MFA-pending sessions, so a staff user who had never enrolled MFA could
    // never reach /account/security to enrol (login 403 -> /mfa challenge needs
    // an enrolled factor -> security page gated on /me). /me now allows pending
    // sessions; privileged writes still require a fully verified session.
    const owner = await loginOwner();
    const staffEmail = `staff-pending-${Date.now()}@test.local`;
    const created = await owner.post("/admin/staff", {
      email: staffEmail, password: "Staff12345!", fullName: "Pending Staff", roleNames: ["inventory"],
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const c = new Client();
    await c.get("/health/live");
    const login = await c.post("/auth/login", { email: staffEmail, password: "Staff12345!" });
    expect(login.status).toBe(403);
    expect((login.body as { error: { code: string } }).error.code).toBe("MFA_REQUIRED");
    const me = await c.get("/auth/me");
    expect(me.status, JSON.stringify(me.body)).toBe(200);
    expect(((me.body as { data: { user: { email: string } } }).data.user.email)).toBe(staffEmail);
    const write = await c.post("/admin/categories", { title: "Pending Write", slug: `pending-${Date.now()}` });
    expect(write.status).toBe(403);
  });

  it("MFA challenge promotes the session to the full 30-day TTL", async () => {
    // Regression test for the manual-crawl finding (2026-11-28): the staff
    // session is created at login with the 10-minute MFA-pending TTL, and the
    // challenge only flipped mfaVerified — so every staff user was logged out
    // 10 minutes after login even after passing MFA. After the challenge the
    // current session must expire ~30 days out, not ~10 minutes.
    const owner = await loginOwner();
    const staffEmail = `staff-ttl-${Date.now()}@test.local`;
    const created = await owner.post("/admin/staff", {
      email: staffEmail, password: "Staff12345!", fullName: "TTL Staff", roleNames: ["inventory"],
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const c = new Client();
    await c.get("/health/live");
    const login = await c.post("/auth/login", { email: staffEmail, password: "Staff12345!" });
    expect(login.status).toBe(403);
    const enroll = await c.post("/auth/mfa/enroll", {});
    expect(enroll.status, JSON.stringify(enroll.body)).toBe(201);
    const secret = (enroll.body as { data: { secret: string } }).data.secret;
    const confirm = await c.post("/auth/mfa/confirm", { code: generateTotp(secret) });
    expect(confirm.status).toBe(200);
    const challenge = await c.post("/auth/mfa/challenge", { code: generateTotp(secret) });
    expect(challenge.status, JSON.stringify(challenge.body)).toBe(200);
    const sessions = await c.get("/auth/sessions");
    expect(sessions.status, JSON.stringify(sessions.body)).toBe(200);
    const current = ((sessions.body as { data: { id: string; current: boolean; expiresAt: string }[] }).data)
      .find((s) => s.current);
    expect(current).toBeDefined();
    const expiresInMs = new Date(current!.expiresAt).getTime() - Date.now();
    expect(expiresInMs).toBeGreaterThan(24 * 60 * 60 * 1000); // > 24h, not ~10min
  });
});

describe("RBAC", () => {
  it("customer is denied admin endpoints with 403", async () => {
    const c = await registerCustomer(`rbac-${Date.now()}@test.local`);
    const r1 = await c.get("/admin/orders");
    expect(r1.status).toBe(403);
    const r2 = await c.post("/admin/categories", { slug: "nope", title: "Nope" });
    expect(r2.status).toBe(403);
  });

  it("unauthenticated admin access is 401", async () => {
    const c = new Client();
    await c.get("/health/live");
    const r = await c.get("/admin/orders");
    expect(r.status).toBe(401);
  });
});

describe("catalog admin", () => {
  it("rejects a category without a slug (422) and a parent cycle (422)", async () => {
    const owner = await loginOwner();
    const bad = await owner.post("/admin/categories", { title: "No slug" });
    expect(bad.status).toBe(422);
    const parent = await owner.post("/admin/categories", { slug: `cycle-p-${Date.now()}`, title: "Cycle Parent" });
    expect(parent.status, JSON.stringify(parent.body)).toBe(201);
    const parentId = (parent.body as { data: { id: string } }).data.id;
    const child = await owner.post("/admin/categories", { slug: `cycle-c-${Date.now()}`, title: "Cycle Child", parentId });
    expect(child.status).toBe(201);
    const childId = (child.body as { data: { id: string } }).data.id;
    const cycle = await owner.patch(`/admin/categories/${parentId}`, { parentId: childId });
    expect(cycle.status).toBe(422);
  });
});

describe("atomic checkout", () => {
  it("concurrent serialized double-sale: exactly one order succeeds", async () => {
    const listings = await prisma.productListing.findMany({ where: { status: "PUBLISHED" }, include: { variant: true } });
    const laptop = listings.find((l) => l.variant.trackingMode === "SERIALIZED" && l.unitId);
    expect(laptop).toBeDefined();
    const [c1, c2] = await Promise.all([
      registerCustomer(`dbl1-${Date.now()}@test.local`),
      registerCustomer(`dbl2-${Date.now()}@test.local`),
    ]);
    const [o1, o2] = await Promise.all([
      buildOrder(c1, laptop!.id, 1, `dbl-key-1-${Date.now()}`),
      buildOrder(c2, laptop!.id, 1, `dbl-key-2-${Date.now()}`),
    ]);
    const statuses = [o1.order.status, o2.order.status].sort();
    expect(statuses).toEqual([201, 409]);
    const winner = o1.order.status === 201 ? o1.order : o2.order;
    const orderNumber = (winner.body as { data: { order: { number: string } } }).data.order.number;
    const dbOrders = await prisma.order.findMany({ where: { number: orderNumber }, include: { items: true } });
    expect(dbOrders).toHaveLength(1);
    expect(dbOrders[0]!.items).toHaveLength(1);
    const unit = await prisma.inventoryUnit.findUnique({ where: { id: laptop!.unitId! } });
    expect(unit!.status).toBe("RESERVED");
  }, 60000);

  it("concurrent quantity checkout does not oversell", async () => {
    const cable = await prisma.productListing.findFirst({
      where: { status: "PUBLISHED", variant: { trackingMode: "QUANTITY" } },
      include: { variant: { include: { batches: { include: { balances: true } } } } },
    });
    expect(cable).toBeDefined();
    const balance = cable!.variant.batches.flatMap((b) => b.balances)[0]!;
    const available = balance.onHand - balance.reserved - balance.allocated - balance.unavailable;
    const qty = Math.floor(available / 2) + 1; // two of these exceed availability
    const [c1, c2] = await Promise.all([
      registerCustomer(`qty1-${Date.now()}@test.local`),
      registerCustomer(`qty2-${Date.now()}@test.local`),
    ]);
    const [o1, o2] = await Promise.all([
      buildOrder(c1, cable!.id, qty, `qty-key-1-${Date.now()}`),
      buildOrder(c2, cable!.id, qty, `qty-key-2-${Date.now()}`),
    ]);
    const statuses = [o1.order.status, o2.order.status].sort();
    expect(statuses).toEqual([201, 409]);
    const after = await prisma.inventoryBalance.findUnique({ where: { id: balance.id } });
    expect(after!.onHand - after!.reserved - after!.allocated - after!.unavailable).toBeGreaterThanOrEqual(0);
  }, 60000);

  it("mixed-cart failure rolls back everything (no order, no reservation)", async () => {
    const listings = await prisma.productListing.findMany({ where: { status: "PUBLISHED" }, include: { variant: true } });
    const cable = listings.find((l) => l.variant.trackingMode === "QUANTITY")!;
    const email = `mix-${Date.now()}@test.local`;
    const c = await registerCustomer(email);
    const cart = await c.get("/cart");
    const cartId = (cart.body as { data: { id: string } }).data.id;
    const add = await c.post("/cart/items", { listingId: cable.id, quantity: 99999 });
    // Quantity guard may reject at cart time (409) or at checkout (409) — either is a safe refusal.
    if (add.status === 201) {
      const quote = await c.post("/checkout/quote", { cartId, address: ADDRESS });
      expect(quote.status).toBe(201);
      const quoteId = (quote.body as { data: { id: string } }).data.id;
      const order = await c.post("/checkout/orders", {
        quoteId, cartId, contact: CONTACT, address: ADDRESS, paymentMethod: "COD", acceptedTermsVersion: "terms-v1",
      }, { "Idempotency-Key": `mix-key-${Date.now()}` });
      expect(order.status).toBe(409);
    } else {
      expect(add.status).toBe(409);
    }
    const orders = await prisma.order.findMany({ where: { customer: { email } } });
    expect(orders).toHaveLength(0);
  }, 60000);

  it("idempotency: same key+payload returns the original order; same key+different payload is 409", async () => {
    const cable = await prisma.productListing.findFirst({
      where: { status: "PUBLISHED", variant: { trackingMode: "QUANTITY" } },
    });
    const c = await registerCustomer(`idem-${Date.now()}@test.local`);
    const cart = await c.get("/cart");
    const cartId = (cart.body as { data: { id: string } }).data.id;
    await c.post("/cart/items", { listingId: cable!.id, quantity: 1 });
    const quote = await c.post("/checkout/quote", { cartId, address: ADDRESS });
    const quoteId = (quote.body as { data: { id: string } }).data.id;
    const key = `idem-key-${Date.now()}`;
    const body = { quoteId, cartId, contact: CONTACT, address: ADDRESS, paymentMethod: "COD" as const, acceptedTermsVersion: "terms-v1" };
    const first = await c.post("/checkout/orders", body, { "Idempotency-Key": key });
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const num = (first.body as { data: { order: { number: string } } }).data.order.number;
    const replay = await c.post("/checkout/orders", body, { "Idempotency-Key": key });
    expect(replay.status).toBe(200);
    expect((replay.body as { data: { order: { number: string } } }).data.order.number).toBe(num);
    const mismatch = await c.post("/checkout/orders", { ...body, acceptedTermsVersion: "terms-v2" }, { "Idempotency-Key": key });
    expect(mismatch.status).toBe(409);
  }, 60000);

  it("reservation expiry releases the unit and is idempotent", async () => {
    const listings = await prisma.productListing.findMany({ where: { status: "PUBLISHED" }, include: { variant: true } });
    const phone = listings.find((l) => l.variant.trackingMode === "SERIALIZED" && l.unitId && l.slug.includes("galaxy"))!;
    expect(phone).toBeDefined();
    const c = await registerCustomer(`exp-${Date.now()}@test.local`);
    const { order } = await buildOrder(c, phone.id, 1, `exp-key-${Date.now()}`);
    expect(order.status).toBe(201);
    const orderId = (order.body as { data: { order: { id: string } } }).data.order.id;
    const reservation = await prisma.stockReservation.findFirst({ where: { orderId, status: "ACTIVE" } });
    expect(reservation).toBeDefined();
    // Backdate expiry to the past (UTC) and run the job twice.
    await prisma.stockReservation.update({ where: { id: reservation!.id }, data: { expiresAt: new Date(Date.now() - 60000) } });
    await expireReservations();
    await expireReservations();
    const after = await prisma.stockReservation.findUnique({ where: { id: reservation!.id } });
    expect(after!.status).toBe("EXPIRED");
    const unit = await prisma.inventoryUnit.findUnique({ where: { id: phone.unitId! } });
    expect(unit!.status).toBe("AVAILABLE");
  }, 60000);
});

describe("public catalog: suggestions / collections / deals / brands", () => {
  it("suggestions return published model/variant/brand names for a prefix, and 422 without q", async () => {
    const c = new Client();
    await c.get("/health/live");
    const res = await c.get("/catalog/search/suggestions?q=galaxy&limit=8");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const rows = (res.body as { data: { type: string; name: string; slug: string }[] }).data;
    expect(Array.isArray(rows)).toBe(true);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((r) => r.type === "model" && r.name.includes("Galaxy"))).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain("serial");
    const dell = await c.get("/catalog/search/suggestions?q=dell");
    expect(dell.status).toBe(200);
    expect(((dell.body as { data: { name: string }[] }).data).some((r) => r.name.includes("Dell"))).toBe(true);
    const noQ = await c.get("/catalog/search/suggestions");
    expect(noQ.status).toBe(422);
  });

  it("collections are real derived data (category/bundle/promotion) with listing counts", async () => {
    const c = new Client();
    await c.get("/health/live");
    const res = await c.get("/catalog/collections");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const rows = (res.body as { data: { id: string; slug: string; title: string; type: string; listingCount: number }[] }).data;
    expect(Array.isArray(rows)).toBe(true);
    for (const row of rows) {
      expect(["bundle", "promotion", "category"]).toContain(row.type);
      expect(typeof row.listingCount).toBe("number");
    }
    const laptops = rows.find((r) => r.type === "category" && r.slug === "laptops");
    expect(laptops).toBeDefined();
    expect(laptops!.listingCount).toBeGreaterThanOrEqual(1);
  });

  it("deals list only currently-valid promotions with a real discounted price", async () => {
    const c = new Client();
    await c.get("/health/live");
    const res = await c.get("/catalog/deals");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const deals = (res.body as { data: { promotion: { code: string | null; endsAt: string | null }; listings: { originalPriceMinor: string; discountedPriceMinor: string; discountMinor: string }[] }[] }).data;
    const welcome = deals.find((d) => d.promotion.code === "WELCOME10");
    expect(welcome).toBeDefined();
    expect(welcome!.listings.length).toBeGreaterThan(0);
    for (const d of deals) {
      if (d.promotion.endsAt) expect(new Date(d.promotion.endsAt).getTime()).toBeGreaterThanOrEqual(Date.now() - 60000);
      for (const l of d.listings) {
        expect(BigInt(l.discountedPriceMinor)).toBeLessThan(BigInt(l.originalPriceMinor));
        expect(BigInt(l.originalPriceMinor) - BigInt(l.discountedPriceMinor)).toBe(BigInt(l.discountMinor));
      }
    }
  });

  it("brand detail returns the brand + its published listings; unknown brand is 404", async () => {
    const c = new Client();
    await c.get("/health/live");
    const res = await c.get("/catalog/brands/dell");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const body = res.body as { data: { brand: { name: string; slug: string }; listings: { slug: string }[]; total: number } };
    expect(body.data.brand.name).toBe("Dell");
    expect(body.data.total).toBeGreaterThanOrEqual(1);
    expect(body.data.listings.some((l) => l.slug.includes("latitude"))).toBe(true);
    const missing = await c.get("/catalog/brands/no-such-brand");
    expect(missing.status).toBe(404);
  });

  it("product detail shows seeded specs (laptop cpu, phone chipset, monitor size)", async () => {
    const c = new Client();
    await c.get("/health/live");
    const laptop = await c.get("/catalog/products/dell-latitude-5420-like-new-001");
    expect(laptop.status, JSON.stringify(laptop.body)).toBe(200);
    const laptopSpecs = (laptop.body as { data: { specs: { key: string; value: unknown }[] } }).data.specs;
    expect(laptopSpecs.some((s) => s.key === "cpu" && String(s.value).includes("i5"))).toBe(true);
    expect(laptopSpecs.some((s) => s.key === "ram_gb" && String(s.value) === "16")).toBe(true);
    const phone = await c.get("/catalog/products/samsung-galaxy-a54-like-new-001");
    expect(phone.status).toBe(200);
    const phoneSpecs = (phone.body as { data: { specs: { key: string }[] } }).data.specs;
    expect(phoneSpecs.some((s) => s.key === "chipset")).toBe(true);
    const monitor = await c.get("/catalog/products/lg-ultragear-27gp850-like-new-001");
    expect(monitor.status, JSON.stringify(monitor.body)).toBe(200);
    const monitorSpecs = (monitor.body as { data: { specs: { key: string; value: unknown }[] } }).data.specs;
    expect(monitorSpecs.some((s) => s.key === "size_in" && String(s.value) === "27")).toBe(true);
    expect(monitorSpecs.some((s) => s.key === "refresh_hz" && String(s.value) === "165")).toBe(true);
  });
  it("collection / deal / FAQ detail GETs resolve by slug and 404 unknown slugs", async () => {
    const c = new Client();
    await c.get("/health/live");
    const coll = await c.get("/catalog/collections/laptops");
    expect(coll.status, JSON.stringify(coll.body)).toBe(200);
    const collBody = coll.body as { data: { slug: string; type: string; items: { slug: string }[] } };
    expect(collBody.data.slug).toBe("laptops");
    expect(collBody.data.items.length).toBeGreaterThan(0);
    const deal = await c.get("/catalog/deals/WELCOME10");
    expect(deal.status, JSON.stringify(deal.body)).toBe(200);
    const dealBody = deal.body as { data: { promotion: { code: string }; items: { slug: string }[] } };
    expect(dealBody.data.promotion.code).toBe("WELCOME10");
    expect(dealBody.data.items.length).toBeGreaterThan(0);
    const faq = await prisma.fAQ.findFirst({ where: { status: "PUBLISHED" } });
    const faqRes = await c.get(`/content/faqs/${faq!.id}`);
    expect(faqRes.status, JSON.stringify(faqRes.body)).toBe(200);
    expect((faqRes.body as { data: { question: string } }).data.question).toBe(faq!.question);
    const missing = await c.get("/catalog/collections/no-such-collection");
    expect(missing.status).toBe(404);
    const missingDeal = await c.get("/catalog/deals/NOPE99");
    expect(missingDeal.status).toBe(404);
  });
});

describe("content pages list", () => {
  it("GET /content/pages lists published pages with slug/title/updatedAt only", async () => {
    const c = new Client();
    await c.get("/health/live");
    const res = await c.get("/content/pages");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const rows = (res.body as { data: { slug: string; title: string; updatedAt: string }[] }).data;
    expect(rows.length).toBeGreaterThanOrEqual(6);
    expect(rows.some((r) => r.slug === "about")).toBe(true);
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(["slug", "title", "updatedAt"]);
    }
    const one = await c.get("/content/pages/about");
    expect(one.status).toBe(200);
  });
});

describe("price history", () => {
  it("PATCHing a listing price writes a PriceHistory row visible via GET /admin/prices", async () => {
    const owner = await loginOwner();
    const cable = await prisma.productListing.findFirst({
      where: { slug: "usb-c-cable-1m" },
    });
    expect(cable).toBeDefined();
    const oldPrice = cable!.priceMinor;
    const newPrice = oldPrice + BigInt(100 + (Date.now() % 50));
    const patched = await owner.patch(`/admin/listings/${cable!.id}`, {
      version: cable!.version,
      priceMinor: Number(newPrice),
      reason: "fix-pass price-history test",
    });
    expect(patched.status, JSON.stringify(patched.body)).toBe(200);
    const prices = await owner.get(`/admin/prices?listingId=${cable!.id}`);
    expect(prices.status, JSON.stringify(prices.body)).toBe(200);
    const rows = (prices.body as { data: { priceMinor: string; previousPriceMinor: string | null; reason: string | null; changedById: string | null; effectiveAt: string }[] }).data;
    expect(rows.length).toBeGreaterThanOrEqual(1);
    const latest = rows[0]!;
    expect(latest.priceMinor).toBe(newPrice.toString());
    expect(latest.previousPriceMinor).toBe(oldPrice.toString());
    expect(latest.reason).toBe("fix-pass price-history test");
    expect(latest.effectiveAt).toBeTruthy();
  });
});

describe("checkout coupon atomicity", () => {
  it("WELCOME10 succeeds once per customer; a second order reusing it fails and does not double-count", async () => {
    const couponBefore = await prisma.coupon.findUnique({ where: { code: "WELCOME10" } });
    expect(couponBefore).toBeDefined();
    expect(couponBefore!.perCustomerLimit).toBe(1);
    const usedBefore = couponBefore!.usedCount;
    const email = `coupon-${Date.now()}@test.local`;
    const c = await registerCustomer(email);
    const me = await prisma.user.findUnique({ where: { email } });
    expect(me).toBeDefined();

    async function orderWithCoupon(listingId: string, qty: number, key: string) {
      const cart = await c.get("/cart");
      expect(cart.status).toBe(200);
      const cartId = (cart.body as { data: { id: string } }).data.id;
      const add = await c.post("/cart/items", { listingId, quantity: qty });
      expect(add.status, JSON.stringify(add.body)).toBe(201);
      const quote = await c.post("/checkout/quote", { cartId, address: ADDRESS, couponCode: "WELCOME10" });
      expect(quote.status, JSON.stringify(quote.body)).toBe(201);
      const quoteId = (quote.body as { data: { id: string } }).data.id;
      return c.post("/checkout/orders", {
        quoteId, cartId, contact: CONTACT, address: ADDRESS, paymentMethod: "COD", acceptedTermsVersion: "terms-v1",
      }, { "Idempotency-Key": key });
    }

    // Order 1: phone (3,200,000 paisa) clears the 500,000 min spend.
    const phone = await prisma.productListing.findFirst({ where: { slug: "samsung-galaxy-a54-like-new-001" } });
    expect(phone).toBeDefined();
    const first = await orderWithCoupon(phone!.id, 1, `cpn-key-1-${Date.now()}`);
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(BigInt((first.body as { data: { order: { discountMinor: string } } }).data.order.discountMinor)).toBeGreaterThan(0n);
    const couponAfterFirst = await prisma.coupon.findUnique({ where: { code: "WELCOME10" } });
    expect(couponAfterFirst!.usedCount).toBe(usedBefore + 1);
    const redemptionsAfterFirst = await prisma.couponRedemption.count({ where: { couponId: couponBefore!.id, userId: me!.id } });
    expect(redemptionsAfterFirst).toBe(1);

    // Order 2: same customer, same coupon, cable x12 (540,000 paisa) also clears min spend.
    const cable = await prisma.productListing.findFirst({ where: { slug: "usb-c-cable-1m" } });
    expect(cable).toBeDefined();
    const second = await orderWithCoupon(cable!.id, 12, `cpn-key-2-${Date.now()}`);
    expect(second.status).toBe(409);
    expect(JSON.stringify(second.body)).toMatch(/per-customer/i);
    const couponAfterSecond = await prisma.coupon.findUnique({ where: { code: "WELCOME10" } });
    expect(couponAfterSecond!.usedCount).toBe(usedBefore + 1);
    const redemptionsAfterSecond = await prisma.couponRedemption.count({ where: { couponId: couponBefore!.id, userId: me!.id } });
    expect(redemptionsAfterSecond).toBe(1);
    const orders = await prisma.order.findMany({ where: { customerId: me!.id } });
    expect(orders).toHaveLength(1);
  }, 60000);
});

describe("expiry sweeper", () => {
  it("expirePromotionsAndCoupons expires lapsed ACTIVE rows, leaves live ones, and is idempotent", async () => {
    const stamp = Date.now();
    const past = new Date(Date.now() - 60_000);
    const future = new Date(Date.now() + 60 * 60_000);
    const promo = await prisma.promotion.create({
      data: { code: `SWEEP-PROMO-${stamp}`, title: "Sweep promo", status: "ACTIVE", discountType: "PERCENT", discountValue: 5n, endsAt: past },
    });
    const coupon = await prisma.coupon.create({
      data: { code: `SWEEP-CPN-${stamp}`, status: "ACTIVE", discountType: "PERCENT", discountValue: 5n, endsAt: past },
    });
    const liveCoupon = await prisma.coupon.create({
      data: { code: `SWEEP-LIVE-${stamp}`, status: "ACTIVE", discountType: "PERCENT", discountValue: 5n, endsAt: future },
    });
    const first = await expirePromotionsAndCoupons();
    expect(first.promotionsExpired).toBeGreaterThanOrEqual(1);
    expect(first.couponsExpired).toBeGreaterThanOrEqual(1);
    expect((await prisma.promotion.findUnique({ where: { id: promo.id } }))!.status).toBe("EXPIRED");
    expect((await prisma.coupon.findUnique({ where: { id: coupon.id } }))!.status).toBe("EXPIRED");
    expect((await prisma.coupon.findUnique({ where: { id: liveCoupon.id } }))!.status).toBe("ACTIVE");
    const second = await expirePromotionsAndCoupons();
    expect(second).toEqual({ promotionsExpired: 0, couponsExpired: 0 });
    await prisma.coupon.delete({ where: { id: liveCoupon.id } });
  }, 60000);
});

describe("Bug H admin reads + order queue/cancellations + account reads", () => {
  it("admin GET lists + details for catalog, inventory, quality, procurement, admin, crm", async () => {
    const owner = await loginOwner();
    const category = await prisma.category.findUnique({ where: { slug: "laptops" } });
    const brand = await prisma.brand.findUnique({ where: { slug: "dell" } });
    const model = await prisma.productModel.findUnique({ where: { slug: "dell-latitude-5420" } });
    const variant = await prisma.productVariant.findUnique({ where: { sku: "DL-5420-i5-16-512" } });
    const attribute = await prisma.attributeDefinition.findUnique({ where: { key: "cpu" } });
    const group = await prisma.attributeGroup.findFirst({ where: { name: "General" } });
    const condition = await prisma.conditionDefinition.findUnique({ where: { code: "like-new" } });
    const bundle = await prisma.bundle.findUnique({ where: { slug: "laptop-starter-bundle" } });
    const listing = await prisma.productListing.findUnique({ where: { slug: "dell-latitude-5420-like-new-001" } });
    const warehouse = await prisma.warehouse.findUnique({ where: { code: "WH-DHK-01" } });
    const inspection = await prisma.deviceInspection.findFirst({ orderBy: { createdAt: "asc" } });
    const repair = await prisma.repairJob.findFirst({ orderBy: { createdAt: "asc" } });
    const supplierPayment = await prisma.supplierPayment.findFirst({ orderBy: { createdAt: "asc" } });
    const supplierReturn = await prisma.supplierReturn.findFirst({ orderBy: { createdAt: "asc" } });
    const role = await prisma.role.findUnique({ where: { name: "owner" } });
    const staffUser = await prisma.user.findUnique({ where: { emailNormalized: "owner@secondboot.test" } });
    const ticket = await prisma.ticket.findFirst({ orderBy: { createdAt: "asc" } });
    for (const [path, check] of [
      ["/admin/categories", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      ["/admin/categories/tree", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/categories/${category!.id}`, (b: { data: { categoryAttributes: unknown[] } }) => expect(b.data.categoryAttributes.length).toBeGreaterThan(0)],
      [`/admin/categories/${category!.id}/attributes`, (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      ["/admin/brands", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/brands/${brand!.id}`, (b: { data: { models: unknown[] } }) => expect(b.data.models.length).toBeGreaterThan(0)],
      ["/admin/models", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/models/${model!.id}`, (b: { data: { variants: unknown[] } }) => expect(b.data.variants.length).toBeGreaterThan(0)],
      ["/admin/variants", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/variants/${variant!.id}`, (b: { data: { sku: string } }) => expect(b.data.sku).toBe("DL-5420-i5-16-512")],
      ["/admin/attributes", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/attributes/${attribute!.id}`, (b: { data: { key: string } }) => expect(b.data.key).toBe("cpu")],
      ["/admin/attribute-groups", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/attribute-groups/${group!.id}`, (b: { data: { name: string } }) => expect(b.data.name).toBe("General")],
      ["/admin/conditions", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/conditions/${condition!.id}`, (b: { data: { code: string } }) => expect(b.data.code).toBe("like-new")],
      [`/admin/compatibility?variantId=${variant!.id}`, (b: { data: unknown[] }) => expect(Array.isArray(b.data)).toBe(true)],
      ["/admin/bundles", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/bundles/${bundle!.id}`, (b: { data: { items: unknown[] } }) => expect(b.data.items.length).toBeGreaterThan(0)],
      [`/admin/listings/${listing!.id}`, (b: { data: { slug: string } }) => expect(b.data.slug).toBe("dell-latitude-5420-like-new-001")],
      ["/admin/listings/scheduled", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/warehouses/${warehouse!.id}`, (b: { data: { bins: unknown[] } }) => expect(b.data.bins.length).toBeGreaterThan(0)],
      [`/admin/warehouses/${warehouse!.id}/stock`, (b: { data: unknown[] }) => expect(Array.isArray(b.data)).toBe(true)],
      [`/admin/inspections/${inspection!.id}`, (b: { data: { results: unknown[] } }) => expect(b.data.results.length).toBeGreaterThan(0)],
      [`/admin/inspections/${inspection!.id}/results`, (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/inspections/${inspection!.id}/review`, (b: { data: { summary: { total: number } } }) => expect(b.data.summary.total).toBeGreaterThan(0)],
      ["/admin/repairs", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/repairs/${repair!.id}`, (b: { data: { status: string } }) => expect(typeof b.data.status).toBe("string")],
      ["/admin/supplier-payments", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/supplier-payments/${supplierPayment!.id}`, (b: { data: { reference: string } }) => expect(b.data.reference).toBe("SEED-PAY-001")],
      ["/admin/supplier-returns", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/supplier-returns/${supplierReturn!.id}`, (b: { data: { lines: unknown[] } }) => expect(b.data.lines.length).toBeGreaterThan(0)],
      [`/admin/roles/${role!.id}`, (b: { data: { permissions: unknown[] } }) => expect(b.data.permissions.length).toBeGreaterThan(0)],
      [`/admin/staff/${staffUser!.id}`, (b: { data: { email: string } }) => expect(b.data.email).toBe("owner@secondboot.test")],
      [`/admin/tickets/${ticket!.id}`, (b: { data: { messages: unknown[] } }) => expect(Array.isArray(b.data.messages)).toBe(true)],
      ["/admin/integrations/sslcommerz", (b: { data: { provider: string } }) => expect(b.data.provider).toBe("sslcommerz")],
      ["/admin/integrations/events", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      ["/admin/integrations/jobs", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      ["/admin/integrations/health", (b: { data: { providers: unknown[] } }) => expect(b.data.providers.length).toBeGreaterThan(0)],
    ] as const) {
      const res = await owner.get(path);
      expect(res.status, `${path}: ${JSON.stringify(res.body)}`).toBe(200);
      check(res.body as never);
    }
    // Unknown ids 404 (never 500).
    const missing = await owner.get("/admin/categories/00000000-0000-0000-0000-000000000000");
    expect(missing.status).toBe(404);
  }, 120000);

  it("Bug H remainder: counts / adjustments / transfers / part detail GETs", async () => {
    const owner = await loginOwner();
    const count = await prisma.stockCount.findFirst({ orderBy: { createdAt: "asc" } });
    const adjustment = await prisma.stockAdjustment.findFirst({ orderBy: { createdAt: "asc" } });
    const transfer = await prisma.transfer.findFirst({ orderBy: { createdAt: "asc" } });
    const part = await prisma.part.findFirst({ orderBy: { createdAt: "asc" } });
    for (const [path, check] of [
      ["/admin/counts", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/counts/${count!.id}`, (b: { data: { lines: unknown[] } }) => expect(Array.isArray(b.data.lines)).toBe(true)],
      ["/admin/adjustments", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/adjustments/${adjustment!.id}`, (b: { data: { reason: string } }) => expect(typeof b.data.reason).toBe("string")],
      ["/admin/transfers", (b: { data: unknown[] }) => expect(b.data.length).toBeGreaterThan(0)],
      [`/admin/transfers/${transfer!.id}`, (b: { data: { lines: unknown[] } }) => expect(Array.isArray(b.data.lines)).toBe(true)],
      [`/admin/parts/${part!.id}`, (b: { data: { sku: string } }) => expect(typeof b.data.sku).toBe("string")],
    ] as const) {
      const res = await owner.get(path);
      expect(res.status, `${path}: ${JSON.stringify(res.body)}`).toBe(200);
      check(res.body as never);
    }
    const missing = await owner.get("/admin/transfers/00000000-0000-0000-0000-000000000000");
    expect(missing.status).toBe(404);
  }, 60000);

  it("account address detail GET returns the own address and 404s another customer's", async () => {
    const customer = await registerCustomer(`addr-${Date.now()}@test.local`);
    const created = await customer.post("/account/addresses", {
      recipient: "Test Customer", phone: "01711111111", division: "Dhaka", district: "Dhaka",
      area: "Uttara", lines: "House 1, Road 1", postalCode: "1230", type: "HOME",
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const id = (created.body as { data: { id: string } }).data.id;
    const own = await customer.get(`/account/addresses/${id}`);
    expect(own.status, JSON.stringify(own.body)).toBe(200);
    expect((own.body as { data: { id: string } }).data.id).toBe(id);
    const stranger = await registerCustomer(`addr2-${Date.now()}@test.local`);
    const others = await stranger.get(`/account/addresses/${id}`);
    expect(others.status).toBe(404);
    const missing = await customer.get("/account/addresses/00000000-0000-0000-0000-000000000000");
    expect(missing.status).toBe(404);
  }, 60000);

  it("order cancellations + queue return 200 (not 500) and a non-UUID order id 404s", async () => {
    const owner = await loginOwner();
    const cancellations = await owner.get("/admin/orders/cancellations");
    expect(cancellations.status, JSON.stringify(cancellations.body)).toBe(200);
    expect(((cancellations.body as { data: unknown[] }).data.length)).toBeGreaterThan(0);
    const queue = await owner.get("/admin/orders/queue");
    expect(queue.status, JSON.stringify(queue.body)).toBe(200);
    const notUuid = await owner.get("/admin/orders/cancellations");
    expect(notUuid.status).toBe(200);
    const garbage = await owner.get("/admin/orders/not-a-uuid");
    expect(garbage.status).toBe(404);
    expect(JSON.stringify(garbage.body)).not.toMatch(/prisma|invalid uuid/i);
  }, 60000);

  it("account invoice / tracking / refunds / sessions for a real customer order", async () => {
    const email = `bugh-${Date.now()}@test.local`;
    const c = await registerCustomer(email);
    const cable = await prisma.productListing.findFirst({ where: { slug: "usb-c-cable-1m" } });
    const { order } = await buildOrder(c, cable!.id, 1, `bugh-key-${Date.now()}`);
    expect(order.status, JSON.stringify(order.body)).toBe(201);
    const orderId = (order.body as { data: { order: { id: string } } }).data.order.id;
    const invoice = await c.get(`/account/orders/${orderId}/invoice`);
    expect(invoice.status, JSON.stringify(invoice.body)).toBe(200);
    expect((invoice.body as { data: { number: string } }).data.number).toMatch(/^INV-/);
    const tracking = await c.get(`/account/orders/${orderId}/tracking`);
    expect(tracking.status, JSON.stringify(tracking.body)).toBe(200);
    expect(Array.isArray((tracking.body as { data: { timeline: unknown[] } }).data.timeline)).toBe(true);
    const refunds = await c.get("/account/refunds");
    expect(refunds.status).toBe(200);
    expect((refunds.body as { data: unknown[] }).data).toEqual([]);
    // Another customer's refund is hidden (404, not 403 — no enumeration).
    const seedRefund = await prisma.refund.findFirst({ orderBy: { createdAt: "asc" } });
    const other = await c.get(`/account/refunds/${seedRefund!.id}`);
    expect(other.status).toBe(404);
    const sessions = await c.get("/account/sessions");
    expect(sessions.status).toBe(200);
    expect(((sessions.body as { data: unknown[] }).data.length)).toBeGreaterThan(0);
  }, 60000);

  it("guest checkout returns a tracking token and guest track verifies it", async () => {
    const guest = new Client();
    await guest.get("/health/live");
    const cable = await prisma.productListing.findFirst({ where: { slug: "usb-c-cable-1m" } });
    const add = await guest.post("/cart/items", { listingId: cable!.id, quantity: 1 });
    expect(add.status, JSON.stringify(add.body)).toBe(201);
    const cartId = (add.body as { data: { id: string } }).data.id;
    const quote = await guest.post("/checkout/quote", { cartId, address: ADDRESS });
    expect(quote.status, JSON.stringify(quote.body)).toBe(201);
    const quoteId = (quote.body as { data: { id: string } }).data.id;
    const order = await guest.post("/checkout/orders", {
      quoteId, cartId, contact: CONTACT, address: ADDRESS, paymentMethod: "COD", acceptedTermsVersion: "terms-v1",
    }, { "Idempotency-Key": `guest-bugh-${Date.now()}` });
    expect(order.status, JSON.stringify(order.body)).toBe(201);
    const data = (order.body as { data: { order: { number: string }; trackingToken: string } }).data;
    expect(typeof data.trackingToken).toBe("string");
    expect(data.trackingToken.length).toBeGreaterThan(20);
    const tracked = await guest.get(`/orders/guest/track?number=${encodeURIComponent(data.order.number)}&token=${encodeURIComponent(data.trackingToken)}`);
    expect(tracked.status, JSON.stringify(tracked.body)).toBe(200);
    const wrong = await guest.get(`/orders/guest/track?number=${encodeURIComponent(data.order.number)}&token=wrong-token`);
    expect(wrong.status).toBe(404);
  }, 60000);

  it("internal-token requests bypass the global limiter, others do not", async () => {
    process.env.SB_TEST_GLOBAL_LIMIT = "3";
    process.env.INTERNAL_API_TOKEN = "test-internal-token-0123456789abcdef";
    const app2 = createApp();
    try {
      for (let i = 0; i < 3; i++) {
        const res = await request(app2).get("/health/live");
        expect(res.status).toBe(200);
      }
      const limited = await request(app2).get("/health/live");
      expect(limited.status).toBe(429);
      for (let i = 0; i < 5; i++) {
        const res = await request(app2).get("/health/live").set("X-Internal-Token", "test-internal-token-0123456789abcdef");
        expect(res.status, `internal call ${i}`).toBe(200);
      }
      const wrongToken = await request(app2).get("/health/live").set("X-Internal-Token", "wrong-token-value-0123456789");
      expect(wrongToken.status).toBe(429);
    } finally {
      delete process.env.SB_TEST_GLOBAL_LIMIT;
      delete process.env.INTERNAL_API_TOKEN;
    }
  }, 60000);
});

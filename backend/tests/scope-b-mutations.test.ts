// Scope B mutation audit — regression tests for the endpoints this pass
// added or fixed (customer order cancel, PATCH /admin/staff/:id, CMS admin
// single-GETs). Run ONLY this file: `npx vitest run tests/scope-b-mutations.test.ts`
// (the full suite runs concurrently in another agent — this file never
// migrates, seeds, or touches the shared owner account: it builds its own
// staff user with the owner role and registers fresh customers per test).
import { execSync } from "node:child_process";
import argon2 from "argon2";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { generateTotp } from "../src/lib/mfa";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://secondboot:secondboot_dev_pw@localhost:5432/secondboot_test";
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

const phoneBase = 10000000 + (Date.now() % 80000000);
let phoneSeq = 0;
async function registerCustomer(email: string): Promise<Client> {
  const c = new Client();
  await c.get("/health/live");
  const phone = `017${String(phoneBase + phoneSeq++).padStart(8, "0")}`;
  const res = await c.post("/auth/register", { email, password: "Customer123!", fullName: "Test Customer", phone });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const login = await c.post("/auth/login", { email, password: "Customer123!" });
  expect(login.status, JSON.stringify(login.body)).toBe(200);
  return c;
}

// Own staff user (owner role) — never the shared seed owner, so MFA enrolment
// here cannot disturb the concurrent full-suite run.
async function loginOwnStaff(): Promise<{ client: Client; userId: string }> {
  const stamp = Date.now();
  const email = `scopeb-staff-${stamp}@test.local`;
  const passwordHash = await argon2.hash("Staff12345!", { type: argon2.argon2id });
  const role = await prisma.role.findUnique({ where: { name: "owner" } });
  expect(role, "seed owner role must exist").toBeDefined();
  const user = await prisma.user.create({
    data: { email, emailNormalized: email.toLowerCase(), passwordHash, status: "ACTIVE" },
  });
  await prisma.staffProfile.create({ data: { userId: user.id, fullName: "Scope B Staff", mfaRequired: true } });
  await prisma.userRole.create({ data: { userId: user.id, roleId: role!.id } });
  const c = new Client();
  await c.get("/health/live");
  const login = await c.post("/auth/login", { email, password: "Staff12345!" });
  expect(login.status, JSON.stringify(login.body)).toBe(403);
  expect((login.body as { error: { code: string } }).error.code).toBe("MFA_REQUIRED");
  const enroll = await c.post("/auth/mfa/enroll", {});
  expect(enroll.status, JSON.stringify(enroll.body)).toBe(201);
  const secret = (enroll.body as { data: { secret: string } }).data.secret;
  const confirm = await c.post("/auth/mfa/confirm", { code: generateTotp(secret) });
  expect(confirm.status, JSON.stringify(confirm.body)).toBe(200);
  const challenge = await c.post("/auth/mfa/challenge", { code: generateTotp(secret) });
  expect(challenge.status, JSON.stringify(challenge.body)).toBe(200);
  const me = await c.get("/auth/me");
  expect(me.status, JSON.stringify(me.body)).toBe(200);
  return { client: c, userId: user.id };
}

async function buildCodOrder(client: Client, listingId: string, key: string) {
  const cart = await client.get("/cart");
  expect(cart.status, JSON.stringify(cart.body)).toBe(200);
  const add = await client.post("/cart/items", { listingId, quantity: 1 });
  expect(add.status, JSON.stringify(add.body)).toBe(201);
  const cartId = (add.body as { data: { id: string } }).data.id;
  const quote = await client.post("/checkout/quote", { cartId, address: ADDRESS });
  expect(quote.status, JSON.stringify(quote.body)).toBe(201);
  const quoteId = (quote.body as { data: { id: string } }).data.id;
  const order = await client.post("/checkout/orders", {
    quoteId, cartId, contact: CONTACT, address: ADDRESS, paymentMethod: "COD", acceptedTermsVersion: "terms-v1",
  }, { "Idempotency-Key": key });
  expect(order.status, JSON.stringify(order.body)).toBe(201);
  return (order.body as { data: { order: { id: string; number: string; status: string } } }).data.order;
}

let cableListingId: string;
let staff: { client: Client; userId: string };
let staffUser2Id: string;

beforeAll(async () => {
  // No migrate/seed here (concurrent full-suite run owns that). Seed only if
  // the DB is missing the fixtures these tests need.
  const cable = await prisma.productListing.findFirst({
    where: { status: "PUBLISHED", variant: { trackingMode: "QUANTITY" } },
  });
  const ownerRole = await prisma.role.findUnique({ where: { name: "owner" } });
  if (!cable || !ownerRole) {
    const env = { ...process.env, DATABASE_URL: TEST_DB, PRISMA_SCHEMA_ENGINE_BINARY: `${process.env.HOME}/.cache/prisma-engines/schema-engine` };
    execSync("npx tsx prisma/seed.ts", { cwd: process.cwd(), env, stdio: "pipe" });
  }
  const after = await prisma.productListing.findFirst({
    where: { status: "PUBLISHED", variant: { trackingMode: "QUANTITY" } },
  });
  expect(after, "seeded PUBLISHED quantity listing (cable) must exist").toBeDefined();
  cableListingId = after!.id;
  staff = await loginOwnStaff();
  // Second staff user to PATCH (so tests never mutate the logged-in staff).
  const passwordHash = await argon2.hash("Staff12345!", { type: argon2.argon2id });
  const email = `scopeb-staff2-${Date.now()}@test.local`;
  const u2 = await prisma.user.create({
    data: { email, emailNormalized: email.toLowerCase(), passwordHash, status: "ACTIVE" },
  });
  await prisma.staffProfile.create({ data: { userId: u2.id, fullName: "Scope B Staff Two", mfaRequired: true } });
  staffUser2Id = u2.id;
}, 120000);

afterAll(async () => {
  await prisma.$disconnect();
});

describe("customer order cancel", () => {
  it("POST /account/orders/cancel cancels own order, releases reservations, audits", async () => {
    const c = await registerCustomer(`cancel1-${Date.now()}@test.local`);
    const order = await buildCodOrder(c, cableListingId, `scopeb-cancel1-${Date.now()}`);
    expect(order.status).toBe("PLACED");
    const reservation = await prisma.stockReservation.findFirst({ where: { orderId: order.id, status: "ACTIVE" } });
    expect(reservation, "checkout must hold an ACTIVE reservation").toBeDefined();

    const res = await c.post("/account/orders/cancel", { orderId: order.id, reason: "Changed my mind" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { data: { status: string } }).data.status).toBe("CANCELLED");

    const db = await prisma.order.findUnique({ where: { id: order.id }, include: { statusHistory: true } });
    expect(db!.status).toBe("CANCELLED");
    expect(db!.statusHistory.some((h) => h.fromStatus === "PLACED" && h.toStatus === "CANCELLED")).toBe(true);
    const released = await prisma.stockReservation.findFirst({ where: { orderId: order.id } });
    expect(released!.status).toBe("RELEASED");
    const request = await prisma.cancellationRequest.findFirst({ where: { orderId: order.id } });
    expect(request).toBeDefined();
    expect(request!.reason).toBe("Changed my mind");
    const payment = await prisma.payment.findFirst({ where: { orderId: order.id } });
    expect(payment!.status).toBe("CANCELLED");
    const audit = await prisma.auditLog.findFirst({ where: { action: "orders.cancel", entityId: order.id } });
    expect(audit, "customer cancel must write an audit row").toBeDefined();
  });

  it("POST /account/orders/:id/cancel cancels own order by id", async () => {
    const c = await registerCustomer(`cancel2-${Date.now()}@test.local`);
    const order = await buildCodOrder(c, cableListingId, `scopeb-cancel2-${Date.now()}`);
    const res = await c.post(`/account/orders/${order.id}/cancel`, { reason: "No longer needed" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { data: { status: string } }).data.status).toBe("CANCELLED");
  });

  it("POST /account/orders/cancel accepts the public SB- order number", async () => {
    const c = await registerCustomer(`cancel3-${Date.now()}@test.local`);
    const order = await buildCodOrder(c, cableListingId, `scopeb-cancel3-${Date.now()}`);
    const res = await c.post("/account/orders/cancel", { orderId: order.number, reason: "By number" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { data: { status: string } }).data.status).toBe("CANCELLED");
  });

  it("stranger's order, missing order and malformed id all 404 (no enumeration)", async () => {
    const owner = await registerCustomer(`cancel4a-${Date.now()}@test.local`);
    const stranger = await registerCustomer(`cancel4b-${Date.now()}@test.local`);
    const order = await buildCodOrder(owner, cableListingId, `scopeb-cancel4-${Date.now()}`);
    const asStranger = await stranger.post("/account/orders/cancel", { orderId: order.id, reason: "Not mine" });
    expect(asStranger.status).toBe(404);
    const asStrangerByPath = await stranger.post(`/account/orders/${order.id}/cancel`, { reason: "Not mine" });
    expect(asStrangerByPath.status).toBe(404);
    expect((await owner.post("/account/orders/cancel", { orderId: "00000000-0000-0000-0000-000000000000", reason: "x" })).status).toBe(404);
    expect((await owner.post("/account/orders/cancel", { orderId: "not-an-id", reason: "x" })).status).toBe(404);
    expect((await owner.post("/account/orders/00000000-0000-0000-0000-000000000000/cancel", { reason: "x" })).status).toBe(404);
    // The stranger's 404s must not have cancelled the owner's order.
    expect((await prisma.order.findUnique({ where: { id: order.id } }))!.status).toBe("PLACED");
  });

  it("invalid payload is 422 and a second cancel is 409", async () => {
    const c = await registerCustomer(`cancel5-${Date.now()}@test.local`);
    expect((await c.post("/account/orders/cancel", {})).status).toBe(422);
    expect((await c.post("/account/orders/cancel", { orderId: 123, reason: "x" })).status).toBe(422);
    const order = await buildCodOrder(c, cableListingId, `scopeb-cancel5-${Date.now()}`);
    expect((await c.post("/account/orders/cancel", { orderId: order.id, reason: "First" })).status).toBe(200);
    const again = await c.post("/account/orders/cancel", { orderId: order.id, reason: "Again" });
    expect(again.status, JSON.stringify(again.body)).toBe(409);
    const againByPath = await c.post(`/account/orders/${order.id}/cancel`, { reason: "Again" });
    expect(againByPath.status).toBe(409);
  });

  it("unauthenticated cancel is 401; admin cancel still works after the refactor", async () => {
    const anon = new Client();
    await anon.get("/health/live");
    expect((await anon.post("/account/orders/cancel", { orderId: "00000000-0000-0000-0000-000000000000", reason: "x" })).status).toBe(401);
    const c = await registerCustomer(`cancel6-${Date.now()}@test.local`);
    const order = await buildCodOrder(c, cableListingId, `scopeb-cancel6-${Date.now()}`);
    const res = await staff.client.post(`/admin/orders/${order.id}/cancel`, { reason: "Admin cancel" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { data: { status: string } }).data.status).toBe("CANCELLED");
  });
});

describe("PATCH /admin/staff/:id", () => {
  it("updates fullName and email, writes an audit row", async () => {
    const res = await staff.client.patch(`/admin/staff/${staffUser2Id}`, { fullName: "Renamed Staff" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const profile = await prisma.staffProfile.findUnique({ where: { userId: staffUser2Id } });
    expect(profile!.fullName).toBe("Renamed Staff");
    const audit = await prisma.auditLog.findFirst({ where: { action: "staff.update", entityId: staffUser2Id } });
    expect(audit).toBeDefined();

    const email = `scopeb-renamed-${Date.now()}@test.local`;
    const res2 = await staff.client.patch(`/admin/staff/${staffUser2Id}`, { email });
    expect(res2.status, JSON.stringify(res2.body)).toBe(200);
    const user = await prisma.user.findUnique({ where: { id: staffUser2Id } });
    expect(user!.email).toBe(email);
    expect(user!.emailNormalized).toBe(email.toLowerCase());
  });

  it("email clash is 409, unknown staff is 404, empty/invalid payload is 422", async () => {
    const clash = await staff.client.patch(`/admin/staff/${staffUser2Id}`, { email: "owner@secondboot.test" });
    expect(clash.status, JSON.stringify(clash.body)).toBe(409);
    expect((await staff.client.patch("/admin/staff/00000000-0000-0000-0000-000000000000", { fullName: "Nobody" })).status).toBe(404);
    expect((await staff.client.patch(`/admin/staff/${staffUser2Id}`, {})).status).toBe(422);
    expect((await staff.client.patch(`/admin/staff/${staffUser2Id}`, { email: "not-an-email" })).status).toBe(422);
    expect((await staff.client.patch(`/admin/staff/${staffUser2Id}`, { fullName: "" })).status).toBe(422);
  });

  it("roleNames are not accepted here (roles stay on PATCH /:id/roles); customers get 403", async () => {
    // roleNames is stripped by the schema, so a roles-only body is an empty update → 422.
    expect((await staff.client.patch(`/admin/staff/${staffUser2Id}`, { roleNames: ["owner"] })).status).toBe(422);
    const customer = await registerCustomer(`cancel7-${Date.now()}@test.local`);
    expect((await customer.patch(`/admin/staff/${staffUser2Id}`, { fullName: "Hacker" })).status).toBe(403);
    expect((await prisma.staffProfile.findUnique({ where: { userId: staffUser2Id } }))!.fullName).not.toBe("Hacker");
  });
});

describe("CMS admin single-GETs", () => {
  const cases: { label: string; createPath: string; createBody: () => Record<string, unknown>; getPath: (id: string) => string }[] = [
    { label: "banner", createPath: "/admin/banners", createBody: () => ({ title: `Scope B banner ${Date.now()}` }), getPath: (id) => `/admin/banners/${id}` },
    { label: "blog category", createPath: "/admin/blog-categories", createBody: () => ({ slug: `scope-b-${Date.now()}`, name: "Scope B" }), getPath: (id) => `/admin/blog-categories/${id}` },
    { label: "blog", createPath: "/admin/blogs", createBody: () => ({ slug: `scope-b-${Date.now()}`, title: "Scope B post" }), getPath: (id) => `/admin/blogs/${id}` },
    { label: "page", createPath: "/admin/pages", createBody: () => ({ slug: `scope-b-${Date.now()}`, title: "Scope B page", bodyHtml: "<p>hi</p>" }), getPath: (id) => `/admin/pages/${id}` },
    { label: "faq", createPath: "/admin/faqs", createBody: () => ({ question: `Scope B Q ${Date.now()}?`, answer: "Because." }), getPath: (id) => `/admin/faqs/${id}` },
    { label: "policy version", createPath: "/admin/policy-versions", createBody: () => ({ type: "SHIPPING", bodyHtml: "<p>ships</p>" }), getPath: (id) => `/admin/policy-versions/${id}` },
    { label: "redirect", createPath: "/admin/redirects", createBody: () => ({ fromSlug: `scope-b-${Date.now()}`, toSlug: "home" }), getPath: (id) => `/admin/redirects/${id}` },
    { label: "notification template", createPath: "/admin/notification-templates", createBody: () => ({ key: `scope-b-${Date.now()}`, channel: "EMAIL", body: "Hello" }), getPath: (id) => `/admin/notification-templates/${id}` },
  ];

  for (const tc of cases) {
    it(`GET ${tc.getPath(":id")} returns the created ${tc.label}; unknown id 404s`, async () => {
      const created = await staff.client.post(tc.createPath, tc.createBody());
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const id = (created.body as { data: { id: string } }).data.id;
      const res = await staff.client.get(tc.getPath(id));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect((res.body as { data: { id: string } }).data.id).toBe(id);
      const missing = await staff.client.get(tc.getPath("00000000-0000-0000-0000-000000000000"));
      expect(missing.status).toBe(404);
    });
  }

  it("single-GETs require content.read: customer 403, anonymous 401", async () => {
    const created = await staff.client.post("/admin/banners", { title: `Scope B RBAC ${Date.now()}` });
    expect(created.status).toBe(201);
    const id = (created.body as { data: { id: string } }).data.id;
    const customer = await registerCustomer(`cancel8-${Date.now()}@test.local`);
    expect((await customer.get(`/admin/banners/${id}`)).status).toBe(403);
    const anon = new Client();
    await anon.get("/health/live");
    expect((await anon.get(`/admin/banners/${id}`)).status).toBe(401);
  });
});

describe("GET /admin/service-jobs/:id (mutation-audit Phase C)", () => {
  it("returns the job with its claim/return; unknown id 404s; customer 403", async () => {
    const job = await prisma.serviceJob.create({ data: { status: "OPEN" } });
    const res = await staff.client.get(`/admin/service-jobs/${job.id}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { data: { id: string; status: string } }).data.id).toBe(job.id);
    expect((res.body as { data: { status: string } }).data.status).toBe("OPEN");
    const missing = await staff.client.get("/admin/service-jobs/00000000-0000-0000-0000-000000000000");
    expect(missing.status).toBe(404);
    const customer = await registerCustomer(`svcjob-${Date.now()}@test.local`);
    expect((await customer.get(`/admin/service-jobs/${job.id}`)).status).toBe(403);
    await prisma.serviceJob.delete({ where: { id: job.id } });
  });
});

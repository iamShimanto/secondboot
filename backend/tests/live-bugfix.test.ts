// Live-bugfix regressions — 2026-11-29 live test (docs/MANUAL_TEST.md).
//   BUG-1: GET /catalog/search 422s when `q` arrives twice (?q=A54&…&q=A54).
//   BUG-2: PATCH /admin/listings/:id 422s on a PUBLISHED listing because
//          updateListingSchema.status only allowed DRAFT|READY.
//   OBS-2: after delivery + COD collection the order's paymentStatus stayed
//          UNPAID and the serialized unit stayed DISPATCHED (never SOLD).
//
// Run ONLY this file:  npx vitest run tests/live-bugfix.test.ts
// (Do not run the full suite in parallel with other workers — shared test
// DB.) beforeAll migrates + seeds like integration.test.ts; the seed resets
// the three serialized units to AVAILABLE and the listings to PUBLISHED, so
// each OBS-2 test takes a different seeded serialized listing.
import { execSync } from "node:child_process";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { generateTotp } from "../src/lib/mfa";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://secondboot:secondboot_dev_pw@localhost:5432/secondboot_test";
const OWNER_EMAIL = "owner@secondboot.test";
const OWNER_PASSWORD = process.env.BOOTSTRAP_OWNER_PASSWORD ?? "Owner123!ChangeMe";
const RUN = `${Date.now().toString(36).slice(-6)}${Math.random().toString(36).slice(2, 6)}`.toLowerCase();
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

/** Drive a fresh COD order for a serialized listing to DISPATCHED. */
async function driveToDispatched(owner: Client, listingSlug: string, key: string) {
  const listing = await prisma.productListing.findUniqueOrThrow({
    where: { slug: listingSlug },
    include: { unit: true },
  });
  expect(listing.status).toBe("PUBLISHED");
  expect(listing.unit?.status).toBe("AVAILABLE");
  const unitId = listing.unitId!;
  const customer = await registerCustomer(`livefix-${RUN}-${key}@test.local`);
  const { order } = await buildOrder(customer, listing.id, 1, `livefix-${key}-${RUN}`);
  expect(order.status, JSON.stringify(order.body)).toBe(201);
  const orderId = (order.body as { data: { order: { id: string } } }).data.order.id;
  const confirm = await owner.post(`/admin/orders/${orderId}/confirm`, {});
  expect(confirm.status, JSON.stringify(confirm.body)).toBe(200);
  expect((await prisma.inventoryUnit.findUniqueOrThrow({ where: { id: unitId } })).status).toBe("ALLOCATED");
  const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
  const warehouse = await prisma.warehouse.findUniqueOrThrow({ where: { code: "WH-DHK-01" } });
  const ship = await owner.post("/admin/shipments", {
    orderId, warehouseId: warehouse.id, items: [{ orderItemId: item.id, quantity: 1 }],
  });
  expect(ship.status, JSON.stringify(ship.body)).toBe(201);
  const shipmentId = (ship.body as { data: { id: string } }).data.id;
  const pick = await owner.post(`/admin/shipments/${shipmentId}/pick`, {});
  expect(pick.status, JSON.stringify(pick.body)).toBe(200);
  const pack = await owner.post(`/admin/shipments/${shipmentId}/pack`, {});
  expect(pack.status, JSON.stringify(pack.body)).toBe(200);
  const dispatch = await owner.post(`/admin/shipments/${shipmentId}/dispatch`, {});
  expect(dispatch.status, JSON.stringify(dispatch.body)).toBe(200);
  expect((await prisma.inventoryUnit.findUniqueOrThrow({ where: { id: unitId } })).status).toBe("DISPATCHED");
  const collection = await prisma.cODCollection.findFirstOrThrow({ where: { shipmentId } });
  expect(collection.status).toBe("EXPECTED");
  return { orderId, shipmentId, unitId, collectionId: collection.id };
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

describe("BUG-1: duplicated q param on public search", () => {
  it("double-q returns 200 with the same results as single-q (was 422)", async () => {
    const anon = new Client();
    await anon.get("/health/live");
    const single = await anon.get("/catalog/search?q=A54&page=1&limit=24");
    expect(single.status, JSON.stringify(single.body)).toBe(200);
    const singleBody = single.body as { data: { id: string }[]; meta: { total: number } };
    expect(singleBody.meta.total).toBeGreaterThanOrEqual(1);
    const doubled = await anon.get("/catalog/search?q=A54&page=1&limit=24&q=A54");
    expect(doubled.status, JSON.stringify(doubled.body)).toBe(200);
    const doubledBody = doubled.body as { data: { id: string }[]; meta: { total: number } };
    expect(doubledBody.meta.total).toBe(singleBody.meta.total);
    expect(doubledBody.data.map((r) => r.id)).toEqual(singleBody.data.map((r) => r.id));
  });
});

describe("BUG-2: editing a PUBLISHED listing", () => {
  it("publish via endpoint, then PATCH with status PUBLISHED saves the price; PUBLISHED->DRAFT is 409", async () => {
    const owner = await loginOwner();
    // Fresh quantity listing (cable variant, accessories has no required
    // attributes, stock available) so the publish endpoint can run it.
    const variant = await prisma.productVariant.findFirstOrThrow({ where: { model: { slug: "usb-c-cable-1m" } } });
    const condition = await prisma.conditionDefinition.findUniqueOrThrow({ where: { code: "like-new" } });
    const created = await owner.post("/admin/listings", {
      variantId: variant.id,
      conditionId: condition.id,
      slug: `live-bugfix-cable-${RUN}`,
      title: `Live bugfix cable ${RUN}`,
      priceMinor: 50000,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const listingId = (created.body as { data: { id: string; version: number } }).data.id;
    const versionOf = async () => (await prisma.productListing.findUniqueOrThrow({ where: { id: listingId } })).version;

    const ready = await owner.patch(`/admin/listings/${listingId}`, { version: await versionOf(), status: "READY" });
    expect(ready.status, JSON.stringify(ready.body)).toBe(200);
    const published = await owner.post(`/admin/listings/${listingId}/publish`, {});
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    expect((published.body as { data: { status: string } }).data.status).toBe("PUBLISHED");

    // The live repro: save a price edit on the PUBLISHED listing.
    const saved = await owner.patch(`/admin/listings/${listingId}`, {
      version: await versionOf(), status: "PUBLISHED", priceMinor: 55000,
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((saved.body as { data: { status: string; priceMinor: string } }).data.status).toBe("PUBLISHED");
    expect((saved.body as { data: { priceMinor: string } }).data.priceMinor).toBe("55000");
    const row = await prisma.productListing.findUniqueOrThrow({ where: { id: listingId } });
    expect(row.priceMinor).toBe(55000n);
    expect(row.status).toBe("PUBLISHED");

    // Real transition guard still holds: PUBLISHED -> DRAFT must 409.
    const toDraft = await owner.patch(`/admin/listings/${listingId}`, { version: await versionOf(), status: "DRAFT" });
    expect(toDraft.status).toBe(409);
    // ARCHIVED stays out of the edit schema (dedicated archive endpoint).
    const toArchived = await owner.patch(`/admin/listings/${listingId}`, { version: await versionOf(), status: "ARCHIVED" });
    expect(toArchived.status).toBe(422);
  });
});

describe("OBS-2: delivery settles the unit + the COD payment", () => {
  it("full COD flow confirm -> pack -> dispatch -> deliver: unit SOLD, SALE movement, payment VERIFIED_PAID", async () => {
    const owner = await loginOwner();
    const { orderId, shipmentId, unitId } = await driveToDispatched(owner, "samsung-galaxy-a54-like-new-001", "obs2-deliver");
    const delivered = await owner.post(`/admin/shipments/${shipmentId}/delivered`, {});
    expect(delivered.status, JSON.stringify(delivered.body)).toBe(200);

    const unit = await prisma.inventoryUnit.findUniqueOrThrow({ where: { id: unitId } });
    expect(unit.status).toBe("SOLD");
    const sale = await prisma.stockMovement.findFirst({
      where: { unitId, reason: "SALE", fromStatus: "DISPATCHED", toStatus: "SOLD", sourceType: "SHIPMENT", sourceId: shipmentId },
    });
    expect(sale).not.toBeNull();
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.status).toBe("DELIVERED");
    expect(order.paymentStatus).toBe("VERIFIED_PAID");
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId, method: "COD" } });
    expect(payment.status).toBe("VERIFIED_PAID");
    const collection = await prisma.cODCollection.findFirstOrThrow({ where: { shipmentId } });
    expect(collection.status).toBe("COLLECTED");
  }, 60000);

  it("manual collectCod before delivery settles the payment; later delivery is idempotent", async () => {
    const owner = await loginOwner();
    const { orderId, shipmentId, unitId, collectionId } = await driveToDispatched(owner, "dell-latitude-5420-like-new-001", "obs2-collect");
    const collected = await owner.post(`/admin/cod-collections/${collectionId}/collect`, {});
    expect(collected.status, JSON.stringify(collected.body)).toBe(200);
    expect((collected.body as { data: { status: string } }).data.status).toBe("COLLECTED");

    // Payment is verified as soon as the cash is collected — not at delivery.
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId, method: "COD" } });
    expect(payment.status).toBe("VERIFIED_PAID");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).paymentStatus).toBe("VERIFIED_PAID");

    // Delivering afterwards must not 409 on the already-settled payment and
    // must flip the unit to SOLD exactly once.
    const delivered = await owner.post(`/admin/shipments/${shipmentId}/delivered`, {});
    expect(delivered.status, JSON.stringify(delivered.body)).toBe(200);
    expect((await prisma.inventoryUnit.findUniqueOrThrow({ where: { id: unitId } })).status).toBe("SOLD");
    expect((await prisma.payment.findFirstOrThrow({ where: { orderId, method: "COD" } })).status).toBe("VERIFIED_PAID");
    const sales = await prisma.stockMovement.count({ where: { unitId, reason: "SALE", toStatus: "SOLD", sourceId: shipmentId } });
    expect(sales).toBe(1);
  }, 60000);

  it("delivering a shipment whose unit was quarantined does not resurrect it to SOLD", async () => {
    const owner = await loginOwner();
    const { shipmentId, unitId } = await driveToDispatched(owner, "lg-ultragear-27gp850-like-new-001", "obs2-quarantine");
    const failed = await owner.post(`/admin/shipments/${shipmentId}/exception`, { reason: "Delivery failed — customer unreachable" });
    expect(failed.status, JSON.stringify(failed.body)).toBe(200);
    expect((await prisma.inventoryUnit.findUniqueOrThrow({ where: { id: unitId } })).status).toBe("QUARANTINE");

    // Courier later reports DELIVERED: markDelivered runs (webhook path has
    // no shipment-status guard), but the guarded SOLD flip only touches
    // DISPATCHED units, so the quarantined unit must stay QUARANTINE.
    const anon = new Client();
    await anon.get("/health/live");
    const webhook = await anon.post("/webhooks/couriers/manual", { shipmentId, status: "DELIVERED" });
    expect(webhook.status, JSON.stringify(webhook.body)).toBe(200);
    expect(((webhook.body as { data: { status?: string } }).data.status)).toBe("DELIVERED");

    expect((await prisma.inventoryUnit.findUniqueOrThrow({ where: { id: unitId } })).status).toBe("QUARANTINE");
    const sales = await prisma.stockMovement.count({ where: { unitId, reason: "SALE", toStatus: "SOLD", sourceId: shipmentId } });
    expect(sales).toBe(0);
  }, 60000);
});

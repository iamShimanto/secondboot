// Mutation audit — Scope A (catalog / inventory / procurement / quality).
// Regression tests for the PATCH endpoints added/fixed by the audit, plus the
// inspection-approve grade contract (grade stays required per the master
// prompt; the frontend must send it).
//
// Run ONLY this file:  npx vitest run tests/mutation-audit-scope-a.test.ts
// It does NOT migrate or seed the DB (another agent may run the full suite
// concurrently), so every fixture uses a unique suffix and the staff user is
// created fresh per run with the owner role + its own MFA factor.
import { randomUUID } from "node:crypto";
import * as argon2 from "argon2";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { generateTotp } from "../src/lib/mfa";

const app = createApp();
const RUN = `${Date.now().toString(36).slice(-6)}${Math.random().toString(36).slice(2, 6)}`.toLowerCase();
const uniq = (p: string) => `${p}-${RUN}`;
const STAFF_EMAIL = `audit-a-${RUN}@secondboot.test`;
const STAFF_PASSWORD = "AuditA123!test";
const MISSING_ID = randomUUID();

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
  async patch(path: string, body: unknown, extra: Record<string, string> = {}) {
    const res = await request(app).patch(this.withPrefix(path)).set("Cookie", this.cookieHeader())
      .set("X-CSRF-Token", this.csrf).set(extra).send(body);
    this.storeCookies(res);
    return res;
  }
}

let staff: Client;
let categoryId = "";
let brandId = "";
let modelId = "";
let variantId = "";
let conditionId = "";
let warehouseId = "";
let binId = "";
let supplierId = "";
let unitId = "";

async function loginStaff(c: Client, email: string, password: string): Promise<void> {
  await c.get("/health/live");
  const login = await c.post("/auth/login", { email, password });
  expect(login.status, JSON.stringify(login.body)).toBe(403);
  expect((login.body as { error?: { code?: string } }).error?.code).toBe("MFA_REQUIRED");
  const enroll = await c.post("/auth/mfa/enroll", {});
  expect(enroll.status, JSON.stringify(enroll.body)).toBe(201);
  const secret = (enroll.body as { data: { secret: string } }).data.secret;
  const confirm = await c.post("/auth/mfa/confirm", { code: generateTotp(secret) });
  expect(confirm.status, JSON.stringify(confirm.body)).toBe(200);
  const challenge = await c.post("/auth/mfa/challenge", { code: generateTotp(secret) });
  expect(challenge.status, JSON.stringify(challenge.body)).toBe(200);
}

beforeAll(async () => {
  // Fresh staff user with the owner role (all permissions), unique per run,
  // so this file never touches the seeded owner's MFA state.
  const hash = await argon2.hash(STAFF_PASSWORD, { type: argon2.argon2id });
  const user = await prisma.user.create({
    data: { email: STAFF_EMAIL, emailNormalized: STAFF_EMAIL, passwordHash: hash, status: "ACTIVE" },
  });
  await prisma.staffProfile.create({ data: { userId: user.id, fullName: "Audit A", employeeCode: `AUD-${RUN}`, mfaRequired: true } });
  const ownerRole = await prisma.role.findUnique({ where: { name: "owner" } });
  expect(ownerRole).not.toBeNull();
  await prisma.userRole.create({ data: { userId: user.id, roleId: ownerRole!.id } });
  staff = new Client();
  await loginStaff(staff, STAFF_EMAIL, STAFF_PASSWORD);

  // Shared fixtures (created once, unique slugs/codes per run).
  const category = await staff.post("/admin/categories", { slug: uniq("ma-cat"), title: `Audit A ${RUN}` });
  expect(category.status, JSON.stringify(category.body)).toBe(201);
  categoryId = (category.body as { data: { id: string } }).data.id;
  const brand = await staff.post("/admin/brands", { slug: uniq("ma-brand"), name: `Audit A ${RUN}` });
  expect(brand.status, JSON.stringify(brand.body)).toBe(201);
  brandId = (brand.body as { data: { id: string } }).data.id;
  const model = await staff.post("/admin/models", { brandId, categoryId, slug: uniq("ma-model"), name: `Audit A ${RUN}` });
  expect(model.status, JSON.stringify(model.body)).toBe(201);
  modelId = (model.body as { data: { id: string } }).data.id;
  const variant = await staff.post("/admin/variants", { modelId, sku: uniq("MA-SKU"), name: `Audit A ${RUN}`, trackingMode: "SERIALIZED" });
  expect(variant.status, JSON.stringify(variant.body)).toBe(201);
  variantId = (variant.body as { data: { id: string } }).data.id;
  const conditions = await staff.get("/admin/conditions?limit=1");
  expect(conditions.status).toBe(200);
  conditionId = (conditions.body as { data: { id: string }[] }).data[0]!.id;
  const warehouse = await staff.post("/admin/warehouses", { code: `MA${RUN.toUpperCase()}`, name: `Audit A ${RUN}` });
  expect(warehouse.status, JSON.stringify(warehouse.body)).toBe(201);
  warehouseId = (warehouse.body as { data: { id: string } }).data.id;
  const bin = await staff.post(`/admin/warehouses/${warehouseId}/bins`, { code: "MA-BIN-1" });
  expect(bin.status, JSON.stringify(bin.body)).toBe(201);
  binId = (bin.body as { data: { id: string } }).data.id;
  const supplier = await staff.post("/admin/suppliers", { name: `Audit A ${RUN}` });
  expect(supplier.status, JSON.stringify(supplier.body)).toBe(201);
  supplierId = (supplier.body as { data: { id: string } }).data.id;
  const unit = await staff.post("/admin/units", {
    variantId, internalCode: uniq("MA-UNIT"), conditionId, warehouseId, receivedCost: 100000,
  });
  expect(unit.status, JSON.stringify(unit.body)).toBe(201);
  unitId = (unit.body as { data: { id: string } }).data.id;
}, 120000);

afterAll(async () => {
  await prisma.$disconnect();
});

describe("auth negatives on the new PATCH routes", () => {
  it("unauthenticated PATCH is 401", async () => {
    const anon = new Client();
    await anon.get("/health/live");
    const res = await anon.patch(`/admin/brands/${brandId}`, { name: "x" });
    expect(res.status).toBe(401);
  });

  it("customer PATCH is 403 (no catalog.update)", async () => {
    const customer = new Client();
    await customer.get("/health/live");
    const email = `audit-a-cust-${RUN}@test.local`;
    const phone = `017${String(20000000 + Math.floor(Math.random() * 79999999)).padStart(8, "0")}`;
    const reg = await customer.post("/auth/register", { email, password: "Customer123!", fullName: "Audit Customer", phone });
    expect(reg.status, JSON.stringify(reg.body)).toBe(201);
    const login = await customer.post("/auth/login", { email, password: "Customer123!" });
    expect(login.status).toBe(200);
    const res = await customer.patch(`/admin/brands/${brandId}`, { name: "x" });
    expect(res.status).toBe(403);
  });
});

describe("catalog PATCH (audit fixes)", () => {
  it("PATCH /admin/models/:id updates name/slug, 404s on missing, 422s on bad refs", async () => {
    const res = await staff.patch(`/admin/models/${modelId}`, { name: `Audit A renamed ${RUN}` });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { data: { name: string } }).data.name).toBe(`Audit A renamed ${RUN}`);
    const missing = await staff.patch(`/admin/models/${MISSING_ID}`, { name: "x" });
    expect(missing.status).toBe(404);
    const badBrand = await staff.patch(`/admin/models/${modelId}`, { brandId: MISSING_ID });
    expect(badBrand.status).toBe(404);
    const badSlug = await staff.patch(`/admin/models/${modelId}`, { slug: "NOT A SLUG" });
    expect(badSlug.status).toBe(422);
  });

  it("PATCH /admin/models/:id rejects a duplicate slug with 409", async () => {
    const other = await staff.post("/admin/models", { brandId, categoryId, slug: uniq("ma-model-2"), name: `Audit A 2 ${RUN}` });
    expect(other.status).toBe(201);
    const dup = await staff.patch(`/admin/models/${modelId}`, { slug: uniq("ma-model-2") });
    expect(dup.status).toBe(409);
  });

  it("PATCH /admin/brands/:id updates + 404s + 422s", async () => {
    const res = await staff.patch(`/admin/brands/${brandId}`, { name: `Audit A brand renamed ${RUN}` });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { data: { name: string } }).data.name).toBe(`Audit A brand renamed ${RUN}`);
    expect((await staff.patch(`/admin/brands/${MISSING_ID}`, { name: "x" })).status).toBe(404);
    expect((await staff.patch(`/admin/brands/${brandId}`, { slug: "BAD SLUG" })).status).toBe(422);
  });

  it("PATCH /admin/attributes/:id updates + 404s + 422s on bad type", async () => {
    const created = await staff.post("/admin/attributes", { key: `ma_attr_${RUN}`, label: "Audit A", type: "TEXT" });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const id = (created.body as { data: { id: string } }).data.id;
    const res = await staff.patch(`/admin/attributes/${id}`, { label: `Audit A renamed ${RUN}`, type: "INTEGER" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { data: { type: string } }).data.type).toBe("INTEGER");
    expect((await staff.patch(`/admin/attributes/${MISSING_ID}`, { label: "x" })).status).toBe(404);
    expect((await staff.patch(`/admin/attributes/${id}`, { type: "text" })).status).toBe(422);
  });

  it("PATCH /admin/categories/:id now accepts slug (was silently dropped)", async () => {
    const res = await staff.patch(`/admin/categories/${categoryId}`, { slug: uniq("ma-cat-renamed") });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { data: { slug: string } }).data.slug).toBe(uniq("ma-cat-renamed"));
  });

  it("PATCH /admin/variants/:id now accepts sku (was silently dropped)", async () => {
    const res = await staff.patch(`/admin/variants/${variantId}`, { sku: uniq("MA-SKU-2") });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { data: { sku: string } }).data.sku).toBe(uniq("MA-SKU-2"));
    const other = await staff.post("/admin/variants", { modelId, sku: uniq("MA-SKU-3"), name: "other", trackingMode: "SERIALIZED" });
    expect(other.status).toBe(201);
    const dup = await staff.patch(`/admin/variants/${variantId}`, { sku: uniq("MA-SKU-3") });
    expect(dup.status).toBe(409);
  });

  it("PATCH /admin/listings/:id accepts the version from the If-Match header (AdminFormPage contract)", async () => {
    const created = await staff.post("/admin/listings", {
      variantId, unitId, conditionId, title: `Audit A listing ${RUN}`, priceMinor: 500000,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const listing = (created.body as { data: { id: string; version: number } }).data;
    // No version in body + no header -> 422 (version still required).
    const noVersion = await staff.patch(`/admin/listings/${listing.id}`, { priceMinor: 600000 });
    expect(noVersion.status).toBe(422);
    // Header version -> 200, price updated, version incremented.
    const ok = await staff.patch(`/admin/listings/${listing.id}`, { priceMinor: 600000 }, { "If-Match": String(listing.version) });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect((ok.body as { data: { priceMinor: string; version: number } }).data.version).toBe(listing.version + 1);
    // Stale header version -> 409.
    const stale = await staff.patch(`/admin/listings/${listing.id}`, { priceMinor: 700000 }, { "If-Match": String(listing.version) });
    expect(stale.status).toBe(409);
  });

  it("PATCH /admin/listings/:id with the listing's current status is a no-op, not a 409 (Phase C re-run)", async () => {
    // Fresh unit: the shared fixture unit already has a live listing from the
    // If-Match test above, and a unit can only have one live listing.
    const unit2 = await staff.post("/admin/units", {
      variantId, internalCode: uniq("MA-UNIT-SAMESTATUS"), conditionId, warehouseId, receivedCost: 100000,
    });
    expect(unit2.status, JSON.stringify(unit2.body)).toBe(201);
    const unit2Id = (unit2.body as { data: { id: string } }).data.id;
    const created = await staff.post("/admin/listings", {
      variantId, unitId: unit2Id, conditionId, title: `Audit A listing same-status ${RUN}`, priceMinor: 500000,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const listing = (created.body as { data: { id: string; version: number; status: string } }).data;
    expect(listing.status).toBe("DRAFT");
    // Edit forms always send the full field set, so an unchanged DRAFT status
    // must save (it used to 409 "Invalid Listing transition: DRAFT -> DRAFT").
    const same = await staff.patch(
      `/admin/listings/${listing.id}`,
      { title: `Audit A listing same-status ${RUN} edited`, status: "DRAFT" },
      { "If-Match": String(listing.version) },
    );
    expect(same.status, JSON.stringify(same.body)).toBe(200);
    expect((same.body as { data: { title: string } }).data.title).toBe(`Audit A listing same-status ${RUN} edited`);
    // Real transitions still work: DRAFT -> READY -> DRAFT are both allowed
    // by the transition map. PUBLISHED is a schema-legal status now (live
    // BUG-2 fix), so DRAFT -> PUBLISHED is a 409 illegal transition, not a
    // 422; ARCHIVED is still schema-rejected (dedicated archive endpoint).
    const after = await staff.get(`/admin/listings/${listing.id}`);
    const v = (after.body as { data: { version: number } }).data.version;
    const toReady = await staff.patch(
      `/admin/listings/${listing.id}`,
      { status: "READY" },
      { "If-Match": String(v) },
    );
    expect(toReady.status, JSON.stringify(toReady.body)).toBe(200);
    const v2 = (toReady.body as { data: { version: number } }).data.version;
    const back = await staff.patch(
      `/admin/listings/${listing.id}`,
      { status: "DRAFT" },
      { "If-Match": String(v2) },
    );
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    const bad = await staff.patch(
      `/admin/listings/${listing.id}`,
      { status: "PUBLISHED" },
      { "If-Match": String(v2 + 1) },
    );
    expect(bad.status).toBe(409);
    const badArchived = await staff.patch(
      `/admin/listings/${listing.id}`,
      { status: "ARCHIVED" },
      { "If-Match": String(v2 + 1) },
    );
    expect(badArchived.status).toBe(422);
  });
});

describe("inventory PATCH (audit fixes)", () => {
  it("PATCH /admin/units/:id updates internalCode/bin, 404s, 422s on foreign bin, 409s on stale If-Match", async () => {
    const res = await staff.patch(`/admin/units/${unitId}`, { internalCode: uniq("MA-UNIT-2") });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { data: { internalCode: string } }).data.internalCode).toBe(uniq("MA-UNIT-2"));
    const withBin = await staff.patch(`/admin/units/${unitId}`, { binId });
    expect(withBin.status, JSON.stringify(withBin.body)).toBe(200);
    expect((withBin.body as { data: { binId: string } }).data.binId).toBe(binId);
    expect((await staff.patch(`/admin/units/${MISSING_ID}`, { internalCode: "x" })).status).toBe(404);
    expect((await staff.patch(`/admin/units/${unitId}`, { binId: MISSING_ID })).status).toBe(404);
    const current = await staff.get(`/admin/units/${unitId}`);
    const version = (current.body as { data: { version: number } }).data.version;
    const stale = await staff.patch(`/admin/units/${unitId}`, { internalCode: uniq("MA-UNIT-3") }, { "If-Match": String(version + 9) });
    expect(stale.status).toBe(409);
    const ok = await staff.patch(`/admin/units/${unitId}`, { internalCode: uniq("MA-UNIT-3") }, { "If-Match": String(version) });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
  });

  it("PATCH /admin/warehouses/:id updates + 404s + 409s on duplicate code", async () => {
    const res = await staff.patch(`/admin/warehouses/${warehouseId}`, { name: `Audit A wh renamed ${RUN}` });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { data: { name: string } }).data.name).toBe(`Audit A wh renamed ${RUN}`);
    expect((await staff.patch(`/admin/warehouses/${MISSING_ID}`, { name: "x" })).status).toBe(404);
    const other = await staff.post("/admin/warehouses", { code: `MB${RUN.toUpperCase()}`, name: `Audit A wh2 ${RUN}` });
    expect(other.status).toBe(201);
    const dup = await staff.patch(`/admin/warehouses/${warehouseId}`, { code: `MB${RUN.toUpperCase()}` });
    expect(dup.status).toBe(409);
  });
});

describe("procurement PATCH (audit fixes)", () => {
  it("PATCH /admin/purchase-orders/:id edits a DRAFT, then 409s once submitted; bad refs 404/422", async () => {
    const created = await staff.post("/admin/purchase-orders", {
      supplierId, warehouseId, lines: [{ variantId, orderedQty: 2, unitCost: 100000 }],
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const po = (created.body as { data: { id: string; version: number } }).data;
    const edited = await staff.patch(`/admin/purchase-orders/${po.id}`, {
      lines: [{ variantId, orderedQty: 3, unitCost: 100000 }],
    });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    expect((edited.body as { data: { totalMinor: string } }).data.totalMinor).toBe("300000");
    expect((await staff.patch(`/admin/purchase-orders/${MISSING_ID}`, { supplierId })).status).toBe(404);
    expect((await staff.patch(`/admin/purchase-orders/${po.id}`, { supplierId: MISSING_ID })).status).toBe(404);
    expect((await staff.patch(`/admin/purchase-orders/${po.id}`, { lines: [] })).status).toBe(422);
    const stale = await staff.patch(`/admin/purchase-orders/${po.id}`, { currency: "USD" }, { "If-Match": String(po.version + 5) });
    expect(stale.status).toBe(409);
    const submitted = await staff.post(`/admin/purchase-orders/${po.id}/submit`, {});
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    const afterSubmit = await staff.patch(`/admin/purchase-orders/${po.id}`, { currency: "USD" });
    expect(afterSubmit.status).toBe(409);
  });

  it("POST /admin/purchase-orders/:id/approve records the confirm-modal reason", async () => {
    const created = await staff.post("/admin/purchase-orders", {
      supplierId, warehouseId, lines: [{ variantId, orderedQty: 1, unitCost: 50000 }],
    });
    expect(created.status).toBe(201);
    const po = (created.body as { data: { id: string } }).data;
    expect((await staff.post(`/admin/purchase-orders/${po.id}/submit`, {})).status).toBe(200);
    const approved = await staff.post(`/admin/purchase-orders/${po.id}/approve`, { reason: `Audit A approve ${RUN}`, version: 2 });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    const fetched = await staff.get(`/admin/purchase-orders/${po.id}`);
    expect(fetched.status).toBe(200);
    const approvals = (fetched.body as { data: { approvals: { reason: string | null }[] } }).data.approvals;
    expect(approvals[0]?.reason).toBe(`Audit A approve ${RUN}`);
  });

  it("a malformed :id is a 400, not a 500 (Phase C re-run)", async () => {
    // The admin UI once sent /admin/purchase-orders/$<uuid>/approve (a
    // `${id}` placeholder left its `$` in the URL) and the API answered 500:
    // Prisma throws PrismaClientValidationError on a non-UUID id, and the
    // error handler had no mapping for it. A bad id matches nothing.
    const bad = await staff.post("/admin/purchase-orders/not-a-uuid/approve", { reason: "x" });
    expect(bad.status, JSON.stringify(bad.body)).toBe(400);
    const dollar = await staff.post("/admin/purchase-orders/$78eb2747-3125-4f70-b769-7c7a52b03135/approve", { reason: "x" });
    expect(dollar.status, JSON.stringify(dollar.body)).toBe(400);
    expect((await staff.post(`/admin/purchase-orders/${MISSING_ID}/approve`, { reason: "x" })).status).toBe(404);
  });
});

describe("quality PATCH (audit fixes)", () => {
  it("PATCH /admin/parts/:id updates + 404s + 422s + 409s on duplicate sku", async () => {
    const created = await staff.post("/admin/parts", { sku: uniq("MA-PART"), name: `Audit A part ${RUN}` });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const part = (created.body as { data: { id: string } }).data;
    const res = await staff.patch(`/admin/parts/${part.id}`, { name: `Audit A part renamed ${RUN}`, unitCost: 25000 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((res.body as { data: { name: string } }).data.name).toBe(`Audit A part renamed ${RUN}`);
    expect((await staff.patch(`/admin/parts/${MISSING_ID}`, { name: "x" })).status).toBe(404);
    expect((await staff.patch(`/admin/parts/${part.id}`, { name: "" })).status).toBe(422);
    const other = await staff.post("/admin/parts", { sku: uniq("MA-PART-2"), name: "other" });
    expect(other.status).toBe(201);
    const dup = await staff.patch(`/admin/parts/${part.id}`, { sku: uniq("MA-PART-2") });
    expect(dup.status).toBe(409);
  });

  it("repair start moves APPROVED -> IN_PROGRESS (missing step: Complete 409s from APPROVED)", async () => {
    const created = await staff.post("/admin/repairs", { unitId, diagnosis: `Audit A repair ${RUN}` });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const repairId = (created.body as { data: { id: string } }).data.id;
    expect((await staff.post(`/admin/repairs/${repairId}/start`, {})).status).toBe(409);
    expect((await staff.post(`/admin/repairs/${repairId}/diagnose`, { diagnosis: `Diag ${RUN}` })).status).toBe(200);
    expect((await staff.post(`/admin/repairs/${repairId}/approve`, { estimateMinor: 12000 })).status).toBe(200);
    const started = await staff.post(`/admin/repairs/${repairId}/start`, {});
    expect(started.status, JSON.stringify(started.body)).toBe(200);
    expect((started.body as { data: { status: string } }).data.status).toBe("IN_PROGRESS");
    expect((await staff.post(`/admin/repairs/${repairId}/start`, {})).status).toBe(409);
    expect((await staff.post(`/admin/repairs/${MISSING_ID}/start`, {})).status).toBe(404);
  });

  it("inspection approve still requires grade (master prompt) — and succeeds once grade is sent", async () => {
    const template = await staff.post("/admin/inspection-templates", {
      categoryId, name: `Audit A template ${RUN}`,
      items: [{ key: "screen", label: "Screen check", type: "PASS_FAIL", required: true }],
    });
    expect(template.status, JSON.stringify(template.body)).toBe(201);
    const templateId = (template.body as { data: { id: string } }).data.id;
    const inspection = await staff.post("/admin/inspections", { unitId, templateId });
    expect(inspection.status, JSON.stringify(inspection.body)).toBe(201);
    const inspectionId = (inspection.body as { data: { id: string } }).data.id;
    expect((await staff.post(`/admin/inspections/${inspectionId}/start`, {})).status).toBe(200);
    const fetched = await staff.get(`/admin/inspections/${inspectionId}`);
    const itemId = (fetched.body as { data: { template: { items: { id: string }[] } } }).data.template.items[0]!.id;
    const results = await staff.post(`/admin/inspections/${inspectionId}/results`, {
      results: [{ itemId, value: "pass", outcome: "PASS" }],
    });
    expect(results.status, JSON.stringify(results.body)).toBe(200);
    // The generic detail action sends { reason, version } with no grade.
    const noGrade = await staff.post(`/admin/inspections/${inspectionId}/approve`, { reason: "looks fine" });
    expect(noGrade.status).toBe(422);
    // With a grade, the same endpoint approves and moves the unit to QC_APPROVED.
    const approved = await staff.post(`/admin/inspections/${inspectionId}/approve`, { grade: "A", reason: "looks fine" });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect((approved.body as { data: { status: string; grade: string } }).data.status).toBe("APPROVED");
    expect((approved.body as { data: { status: string; grade: string } }).data.grade).toBe("A");
    const unit = await staff.get(`/admin/units/${unitId}`);
    expect((unit.body as { data: { status: string } }).data.status).toBe("QC_APPROVED");
  });
});

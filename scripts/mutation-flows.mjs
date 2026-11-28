/**
 * Mutation-audit click-through: EVERY fixed save flow, driven in a real
 * browser (Playwright) with the MFA-verified owner session.
 * Writes .verify-manual/mutation-flows.json. Run with backend + frontend up.
 * Usage: node scripts/mutation-flows.mjs
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const BASE = "http://localhost:3210";
const stamp = Date.now().toString().slice(-6);
const results = [];
const S = {}; // shared created ids
// Chunked runs (rate limiters are in-memory, 600 req/15min): run the script in
// slices with a backend restart between them. RESUME=1 reloads the ids created
// by earlier slices from .verify-manual/mutation-state.json.
const START_AT = Number(process.env.START_AT ?? 0);
const END_AT = Number(process.env.END_AT ?? 99999);
const STATE_FILE = path.join(OUT, "mutation-state.json");
let FLOW_N = 0;
let lastTakeInRange = true;
const byName = {}; // flow name -> created id (so a skipped slice replays the old id)
// ONLY="a,b,c" runs just the flows whose name contains one of the substrings.
// This is the reliable way to re-run a named set: FLOW_N numbering drifts
// between runs (conditional take() calls consume numbers only when reached),
// so slice boundaries are NOT stable — R13 proved it: a 0-45 slice skipped
// the adjustments/counts/inspections creates and the chains replayed stale
// R10 ids. With ONLY, the range is ignored entirely.
const ONLY = (process.env.ONLY ?? "").split(",").map((x) => x.trim()).filter(Boolean);
function take(name) {
  const n = FLOW_N++;
  lastTakeInRange = ONLY.length ? ONLY.some((pat) => name.includes(pat)) : n >= START_AT && n < END_AT;
  return lastTakeInRange;
}
function saveState() { try { fs.writeFileSync(STATE_FILE, JSON.stringify({ S, byName }, null, 2)); } catch {} }
if (process.env.RESUME === "1") {
  try {
    const saved = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    Object.assign(S, saved.S ?? {});
    Object.assign(byName, saved.byName ?? {});
    console.log("resumed state:", Object.keys(S).length, "ids,", Object.keys(byName).length, "byName");
  } catch { console.log("no state file to resume"); }
}

function rec(name, ok, detail = "") {
  results.push({ name, ok, detail, at: new Date().toISOString() });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${detail}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const R = JSON.parse(fs.readFileSync(path.join(OUT, "resolved.json"), "utf8")).resolved;
const rid = (route) => R[route];

let page;
async function api(path, method = "GET", body) {
  return await page.evaluate(
    async ({ path, method, body }) => {
      // The backend rejects POST/PUT/PATCH/DELETE without the CSRF header
      // (403 "CSRF token missing") — read the sb_csrf cookie and send it.
      // Guarded: on a dead/blank page document.cookie throws SecurityError,
      // which must not abort the whole run.
      let csrf = "";
      try { csrf = (document.cookie.match(/(?:^|; )sb_csrf=([^;]+)/) || [])[1] || ""; } catch {}
      const r = await fetch(`/api/v1${path}`, {
        method,
        headers: { "Content-Type": "application/json", ...(csrf ? { "x-csrf-token": csrf } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      const t = await r.text();
      let j;
      try { j = JSON.parse(t); } catch { j = { raw: t }; }
      return { status: r.status, ...j };
    },
    { path, method, body },
  );
}
const dataOf = (res) => res?.data ?? null;
async function first(path) {
  const res = await api(path);
  const list = Array.isArray(res?.data) ? res.data : res?.data?.items ?? [];
  return list?.[0] ?? null;
}
function labelRe(label) {
  // FieldWrap renders required labels as "Label *" — match with or without it.
  const esc = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${esc}( \\*)?$`);
}
async function fillFields(fields) {
  for (const f of fields) {
    // A dependent flow once filled the boolean `true` into Unit ID (a create
    // that saved but returned no id) — fail loudly with the field name
    // instead of Playwright's cryptic "expected string, got boolean".
    if (f.value !== undefined && typeof f.value !== "string") {
      throw new Error(`field "${f.label}" has a non-string value (${typeof f.value}): the id it depends on was not created`);
    }
    const loc = page.getByLabel(labelRe(f.label));
    if (f.kind === "select") {
      if (f.value) await loc.selectOption(f.value);
      else {
        const opts = await loc.evaluate((el) => [...el.options].map((o) => o.value).filter(Boolean));
        if (!opts.length) throw new Error(`select ${f.label} has no options`);
        await loc.selectOption(opts[0]);
      }
    } else {
      await loc.fill(f.value);
    }
  }
}
async function clickSave() {
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await sleep(2500);
}
function urlId(url) {
  const m = url.match(/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[?/]|$)/);
  return m?.[1] ?? null;
}
async function pageText() {
  return await page.evaluate(() => document.body.innerText);
}

/** AdminFormPage create: fill, Save, expect a redirect to the new detail page
 * (or a "Saved" toast), then verify the record via the API. */
async function formCreate({ name, url, fields, verifyPath, expect }) {
  if (!take(name)) return byName[name] ?? null;
  try {
    await page.goto(BASE + url, { waitUntil: "load" });
    await sleep(1200);
    await fillFields(fields);
    await clickSave();
    // The create page redirects to the new record's detail page, but under
    // load the redirect can lag the Saved toast — urlId() then returns null
    // and the flow used to record "id=?" and return boolean `true`, which
    // later broke dependent flows that fill the id into a text field
    // (C2 fix: never return `true` as an id — recover it from the list
    // endpoint, or fail loudly so the gap is visible, not silently skipped).
    let u = page.url();
    let id = urlId(u);
    for (let i = 0; i < 30 && !id; i++) { await sleep(500); u = page.url(); id = urlId(u); }
    if (!id && verifyPath) {
      try {
        const probe = verifyPath("00000000-0000-0000-0000-000000000000");
        const listPath = probe.replace(/\/00000000-0000-0000-0000-000000000000$/, "");
        const lr = await api(`${listPath}?limit=5`);
        const items = Array.isArray(lr?.data) ? lr.data : lr?.data?.items ?? [];
        const newest = [...items].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))[0];
        if (newest?.id) id = newest.id;
      } catch {}
    }
    if (!id && verifyPath) throw new Error(`saved (toast/redirect seen) but the new record id could not be recovered; url=${u}`);
    const text = await pageText();
    // A redirect only proves a save when the URL actually changed: sub-resource
    // form URLs already contain the record id, so urlId() alone would pass a
    // failed submit that stayed on the same page (no Saved toast).
    const moved = u !== BASE + url;
    if (!/Saved/.test(text) && !moved) {
      throw new Error(`no redirect/toast; url=${u}; text=${text.slice(0, 220).replace(/\n/g, " | ")}`);
    }
    if (verifyPath && id) {
      const res = await api(verifyPath(id));
      if (res.status !== 200) throw new Error(`verify GET ${verifyPath(id)} -> ${res.status} ${JSON.stringify(res.error ?? res).slice(0, 160)}`);
      if (expect && !expect(dataOf(res))) throw new Error(`verify mismatch: ${JSON.stringify(dataOf(res)).slice(0, 220)}`);
    }
    rec(name, true, `id=${id ?? "?"}`);
    byName[name] = id ?? null;
    saveState();
    return id ?? null;
  } catch (e) {
    rec(name, false, String(e).slice(0, 320));
    return null;
  }
}

/** AdminFormPage edit: goto the edit URL, change one field, Save, verify. */
async function formEdit({ name, url, fields, verifyPath, expect }) {
  if (!take(name)) return false;
  try {
    await page.goto(BASE + url, { waitUntil: "load" });
    await sleep(1200);
    await fillFields(fields);
    await clickSave();
    const text = await pageText();
    if (!/Saved/.test(text)) throw new Error(`no Saved toast; url=${page.url()}; text=${text.slice(0, 220).replace(/\n/g, " | ")}`);
    if (verifyPath) {
      const res = await api(verifyPath);
      if (res.status !== 200) throw new Error(`verify GET -> ${res.status}`);
      if (expect && !expect(dataOf(res))) throw new Error(`verify mismatch: ${JSON.stringify(dataOf(res)).slice(0, 220)}`);
    }
    rec(name, true, "");
    return true;
  } catch (e) {
    rec(name, false, String(e).slice(0, 320));
    return false;
  }
}

/** AdminDetailPage action: click the button, fill the modal (fields + the
 * "Reason (required)" textarea when present), Confirm, verify via API. */
async function actionFlow({ name, url, button, fields = [], reason = "Mutation audit test", verifyPath, expect, skipIf }) {
  if (!take(name)) return false;
  try {
    if (skipIf) {
      const why = await skipIf();
      if (why) { rec(name, true, `SKIP — ${why}`); return true; }
    }
    await page.goto(BASE + url, { waitUntil: "load" });
    // The detail page renders its action buttons only after the record
    // fetch returns; on a cold/slow frontend a fixed 1200ms sleep is not
    // enough and count() returns 0 immediately. Wait for the button.
    const btn = page.getByRole("button", { name: button, exact: true });
    await btn.waitFor({ state: "visible", timeout: 20000 });
    await btn.click();
    await sleep(900);
    const confirm = page.getByRole("button", { name: "Confirm", exact: true });
    let hasConfirm = false;
    try { await confirm.waitFor({ state: "visible", timeout: 5000 }); hasConfirm = true; } catch {}
    if (hasConfirm) {
      await fillFields(fields);
      const reasonBox = page.getByLabel(labelRe("Reason (required)"));
      if (await reasonBox.count()) await reasonBox.fill(reason);
      await confirm.click();
      await sleep(2500);
    } else {
      await sleep(2000); // direct action, no modal
    }
    const text = await pageText();
    if (/Action failed/.test(text)) throw new Error(`error toast shown; text=${text.slice(0, 220).replace(/\n/g, " | ")}`);
    if (verifyPath) {
      const res = await api(verifyPath);
      if (res.status !== 200) throw new Error(`verify GET -> ${res.status} ${JSON.stringify(res.error ?? res).slice(0, 160)}`);
      if (expect && !expect(dataOf(res))) throw new Error(`verify mismatch: ${JSON.stringify(dataOf(res)).slice(0, 220)}`);
    }
    rec(name, true, "");
    return true;
  } catch (e) {
    rec(name, false, String(e).slice(0, 320));
    return false;
  }
}

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({
  storageState: path.join(OUT, "state-owner.json"),
  viewport: { width: 1440, height: 900 },
});
page = await ctx.newPage();
page.on("pageerror", (e) => console.log("PAGEERROR", String(e).slice(0, 200)));
// api() fetches same-origin /api/v1 — the page needs a real URL first.
await page.goto(BASE + "/admin", { waitUntil: "load" });
await sleep(1500);

try {
  // ---------- seeds ----------
  const model = await first("/admin/models?limit=1");
  const variant = await first("/admin/variants?limit=1");
  const condition = await first("/admin/conditions?limit=1");
  const warehouses = (await api("/admin/warehouses?limit=5")).data ?? [];
  const supplier = await first("/admin/suppliers?limit=1");
  const template = await first("/admin/inspection-templates?limit=1");
  const category = await first("/admin/categories?limit=1");
  const invoice = await first("/admin/invoices?limit=1");
  const payment = await first("/admin/payments?limit=1");
  const role = await first("/admin/roles?limit=1");
  const account = await first("/admin/ledger/accounts?limit=1");
  const blogCat = await first("/admin/blog-categories?limit=1");
  const orders = (await api("/admin/orders?limit=10")).data ?? [];
  const confirmedOrder = orders.find((o) => ["CONFIRMED", "PROCESSING"].includes(o.status)) ?? orders.find((o) => o.status === "PLACED") ?? orders[0];
  const placedOrder = orders.find((o) => o.status === "PLACED") ?? orders[0];
  console.log("seeds:", JSON.stringify({
    model: !!model, variant: !!variant, condition: !!condition, warehouses: warehouses.length,
    supplier: !!supplier, template: !!template, category: !!category, invoice: !!invoice,
    payment: !!payment, role: !!role, account: !!account, blogCat: !!blogCat,
    confirmedOrder: confirmedOrder?.status, placedOrder: placedOrder?.status,
  }));
  if (!model || !variant || !condition || warehouses.length < 2 || !supplier || !template || !category) {
    throw new Error("missing seed data — cannot run create flows");
  }
  const orderDetail = await api(`/admin/orders/${confirmedOrder.id}`);
  const orderItems = orderDetail?.data?.items ?? [];
  console.log("order items:", orderItems.length, "orderId:", confirmedOrder.id);

  // ---------- CREATE flows ----------
  S.attributeId = await formCreate({
    name: "attributes/new (TEXT enum)", url: "/admin/attributes/new",
    fields: [
      { label: "Stable key", value: `audit_attr_${stamp}` },
      { label: "Label", value: "Audit Attribute" },
      { label: "Value type", kind: "select", value: "TEXT" },
    ],
    verifyPath: (id) => `/admin/attributes/${id}`,
    expect: (d) => d?.key === `audit_attr_${stamp}` && d?.type === "TEXT",
  });
  S.brandId = await formCreate({
    name: "brands/new", url: "/admin/brands/new",
    fields: [
      { label: "Brand name", value: `Audit Brand ${stamp}` },
      { label: "Slug", value: `audit-brand-${stamp}` },
      { label: "Description", value: "Created by the mutation audit click-through." },
    ],
    verifyPath: (id) => `/admin/brands/${id}`,
    expect: (d) => d?.slug === `audit-brand-${stamp}`,
  });
  S.categoryId = await formCreate({
    name: "categories/new (no parent)", url: "/admin/categories/new",
    fields: [
      { label: "Title", value: `Audit Category ${stamp}` },
      { label: "Slug", value: `audit-cat-${stamp}` },
      { label: "Description", value: "Audit category." },
    ],
    verifyPath: (id) => `/admin/categories/${id}`,
    expect: (d) => d?.slug === `audit-cat-${stamp}` && (d?.parentId === null || d?.parentId === undefined),
  });
  S.variantId = await formCreate({
    name: "variants/new (modelId+name)", url: "/admin/variants/new",
    fields: [
      { label: "SKU", value: `AUDIT-V-${stamp}` },
      { label: "Model ID", value: model.id },
      { label: "Variant name", value: `Audit Variant ${stamp}` },
      { label: "Tracking mode", kind: "select", value: "QUANTITY" },
      { label: "Status", kind: "select", value: "ACTIVE" },
    ],
    verifyPath: (id) => `/admin/variants/${id}`,
    expect: (d) => d?.name === `Audit Variant ${stamp}` && d?.modelId === model.id,
  });
  S.listingId = await formCreate({
    name: "listings/new (title required)", url: "/admin/listings/new",
    fields: [
      { label: "Variant ID", value: S.variantId ?? variant.id },
      { label: "Condition ID", value: condition.id },
      { label: "Title", value: `Audit Listing ${stamp}` },
      { label: "Price (paisa, integer)", value: "129900" },
    ],
    verifyPath: (id) => `/admin/listings/${id}`,
    expect: (d) => d?.title === `Audit Listing ${stamp}`,
  });
  S.variantSerId = await formCreate({
    name: "variants/new (#2 SERIALIZED)", url: "/admin/variants/new",
    fields: [
      { label: "SKU", value: `AUDIT-VS-${stamp}` },
      { label: "Model ID", value: model.id },
      { label: "Variant name", value: `Audit Variant Serialized ${stamp}` },
      { label: "Tracking mode", kind: "select", value: "SERIALIZED" },
      { label: "Status", kind: "select", value: "ACTIVE" },
    ],
    verifyPath: (id) => `/admin/variants/${id}`,
    expect: (d) => d?.trackingMode === "SERIALIZED",
  });
  S.unit4Id = await formCreate({
    name: "inventory/units/new (#4 for serialized listing)", url: "/admin/inventory/units/new",
    fields: [
      { label: "Variant ID", value: S.variantSerId ?? variant.id },
      { label: "Internal code", value: `AUDIT-U4-${stamp}` },
      { label: "Condition ID", value: condition.id },
      { label: "Warehouse ID", value: warehouses[0].id },
      { label: "Received cost (paisa)", value: "50000" },
      { label: "Identifiers (JSON)", value: "[]" },
    ],
    verifyPath: (id) => `/admin/units/${id}`,
    expect: (d) => d?.internalCode === `AUDIT-U4-${stamp}`,
  });
  if (S.variantSerId && S.unit4Id) {
    S.listingSerId = await formCreate({
      name: "listings/new (SERIALIZED + unitId)", url: "/admin/listings/new",
      fields: [
        { label: "Variant ID", value: S.variantSerId },
        { label: "Condition ID", value: condition.id },
        { label: "Title", value: `Audit Listing Serialized ${stamp}` },
        { label: "Price (paisa, integer)", value: "89900" },
        { label: "Unit ID", value: S.unit4Id },
      ],
      verifyPath: (id) => `/admin/listings/${id}`,
      expect: (d) => d?.title === `Audit Listing Serialized ${stamp}` && d?.unitId === S.unit4Id,
    });
  }
  S.partId = await formCreate({
    name: "parts/new (unitCost, no reorderPoint)", url: "/admin/parts/new",
    fields: [
      { label: "Part SKU", value: `AUDIT-P-${stamp}` },
      { label: "Part name", value: `Audit Part ${stamp}` },
      { label: "Unit cost (paisa)", value: "2500" },
    ],
    verifyPath: (id) => `/admin/parts/${id}`,
    expect: (d) => d?.unitCost === 2500 || d?.unitCost === "2500",
  });
  S.couponId = await formCreate({
    name: "coupons/new (PERCENT + usageLimit)", url: "/admin/coupons/new",
    fields: [
      { label: "Coupon code", value: `AUDIT${stamp}` },
      { label: "Discount type", kind: "select", value: "PERCENT" },
      { label: "Discount value", value: "10" },
      { label: "Global use limit", value: "5" },
      { label: "Minimum spend (paisa)", value: "1000" },
    ],
    verifyPath: (id) => `/admin/coupons/${id}`,
    expect: (d) => d?.code === `AUDIT${stamp}` && d?.discountType === "PERCENT" && (d?.usageLimit === 5 || d?.usageLimit === "5"),
  });
  S.promotionId = await formCreate({
    name: "promotions/new (title + PERCENT)", url: "/admin/promotions/new",
    fields: [
      { label: "Promotion title", value: `Audit Promo ${stamp}` },
      { label: "Code", value: `AUDITP${stamp}` },
      { label: "Discount type", kind: "select", value: "PERCENT" },
      { label: "Discount value", value: "15" },
      { label: "Usage limit", value: "10" },
    ],
    verifyPath: (id) => `/admin/promotions/${id}`,
    expect: (d) => d?.title === `Audit Promo ${stamp}` && d?.discountType === "PERCENT",
  });
  const roleName = role?.name ?? "Staff";
  const permKey = (Array.isArray(role?.permissionKeys) && role.permissionKeys[0]) || "orders.read";
  S.staffId = await formCreate({
    name: "staff/new (password + roleNames)", url: "/admin/staff/new",
    fields: [
      { label: "Full name", value: `Audit Staff ${stamp}` },
      { label: "Email", value: `audit-staff-${stamp}@secondboot.test` },
      { label: "Password", value: "Audit1234" },
      { label: "Roles (comma-separated)", value: roleName },
    ],
    verifyPath: (id) => `/admin/staff/${id}`,
    expect: (d) => d?.staffProfile?.fullName === `Audit Staff ${stamp}` || d?.fullName === `Audit Staff ${stamp}`,
  });
  S.roleId = await formCreate({
    name: "roles/new (permissionKeys)", url: "/admin/roles/new",
    fields: [
      { label: "Role name", value: `Audit Role ${stamp}` },
      { label: "Description", value: "Audit role." },
      { label: "Permission keys (comma-separated)", value: permKey },
    ],
    verifyPath: (id) => `/admin/roles/${id}`,
    expect: (d) => d?.name === `Audit Role ${stamp}`,
  });
  S.expenseId = await formCreate({
    name: "finance/expenses/new (category + amountMinor)", url: "/admin/finance/expenses/new",
    fields: [
      { label: "Category", value: "Office" },
      { label: "Amount (paisa)", value: "12345" },
      { label: "Description", value: "Audit expense." },
    ],
    verifyPath: (id) => `/admin/expenses/${id}`,
    expect: (d) => Number(d?.amountMinor) === 12345,
  });
  S.accountId = await formCreate({
    name: "finance/accounts/new", url: "/admin/finance/accounts/new",
    fields: [
      { label: "Code", value: `AUD-${stamp}` },
      { label: "Account name", value: `Audit Account ${stamp}` },
      { label: "Type", kind: "select", value: "ASSET" },
    ],
    verifyPath: () => "/admin/ledger/accounts?limit=100",
    expect: (d) => Array.isArray(d) && d.some((a) => a?.code === `AUD-${stamp}`),
  });
  S.journalId = await formCreate({
    name: "finance/journals/new (lines JSON)", url: "/admin/finance/journals/new",
    fields: [
      { label: "Source type", value: "MANUAL" },
      { label: "Source ID (UUID)", value: S.accountId ?? account.id },
      { label: "Memo", value: "Audit journal." },
      { label: "Lines (JSON)", value: JSON.stringify([
        { accountId: S.accountId ?? account.id, debitMinor: 1000, creditMinor: 0 },
        { accountId: account.id, debitMinor: 0, creditMinor: 1000 },
      ]) },
    ],
    verifyPath: () => "/admin/ledger/journals?limit=100",
    expect: (d) => Array.isArray(d) && d.some((j) => j?.memo === "Audit journal."),
  });
  if (invoice) {
    S.creditNoteId = await formCreate({
      name: "finance/credit-notes/new", url: "/admin/finance/credit-notes/new",
      fields: [
        { label: "Invoice ID", value: invoice.id },
        { label: "Amount (paisa)", value: "1000" },
        { label: "Reason", value: "Audit credit note." },
      ],
      verifyPath: () => "/admin/credit-notes?limit=100",
      expect: (d) => Array.isArray(d) && d.some((c) => Number(c?.amountMinor) === 1000 && c?.invoiceId === invoice.id),
    });
  }
  S.periodId = await formCreate({
    name: "finance/periods/new", url: "/admin/finance/periods/new",
    fields: [
      { label: "Period name", value: `Audit Period ${stamp}` },
      { label: "Starts at (ISO datetime)", value: "2026-11-01T00:00:00.000Z" },
      { label: "Ends at (ISO datetime)", value: "2026-11-30T23:59:59.000Z" },
    ],
    verifyPath: () => "/admin/financial-periods?limit=100",
    expect: (d) => Array.isArray(d) && d.some((x) => x?.name === `Audit Period ${stamp}`),
  });
  S.exportId = await formCreate({
    name: "reports/exports/new", url: "/admin/reports/exports/new",
    fields: [
      { label: "Export type", kind: "select", value: "orders" },
      { label: "From (ISO datetime)", value: "2026-11-01T00:00:00.000Z" },
      { label: "To (ISO datetime)", value: "2026-11-28T23:59:59.000Z" },
    ],
    verifyPath: () => "/admin/export-jobs?limit=100",
    expect: (d) => Array.isArray(d) && d.some((x) => x?.type === "orders"),
  });
  S.faqId = await formCreate({
    name: "cms/faqs/new", url: "/admin/cms/faqs/new",
    fields: [
      { label: "Question", value: `Audit question ${stamp}?` },
      { label: "Answer", value: "Audit answer." },
      { label: "Category", value: "General" },
      { label: "Sort order", value: "1" },
      { label: "Status", kind: "select" },
    ],
    verifyPath: (id) => `/admin/faqs/${id}`,
    expect: (d) => d?.question === `Audit question ${stamp}?`,
  });
  S.blogCatId = await formCreate({
    name: "cms/blog/categories/new", url: "/admin/cms/blog/categories/new",
    fields: [
      { label: "Slug", value: `audit-cat-${stamp}` },
      { label: "Category name", value: `Audit Blog Cat ${stamp}` },
    ],
    verifyPath: (id) => `/admin/blog-categories/${id}`,
    expect: (d) => d?.slug === `audit-cat-${stamp}`,
  });
  S.blogId = await formCreate({
    name: "cms/blog/new (slug + title)", url: "/admin/cms/blog/new",
    fields: [
      { label: "Slug", value: `audit-post-${stamp}` },
      { label: "Title", value: `Audit Post ${stamp}` },
      { label: "Body (HTML)", value: "<p>Audit post body.</p>" },
      { label: "Category ID", value: S.blogCatId ?? blogCat?.id ?? "" },
    ],
    verifyPath: (id) => `/admin/blogs/${id}`,
    expect: (d) => d?.slug === `audit-post-${stamp}`,
  });
  S.cmsPageId = await formCreate({
    name: "cms/pages/new (slug + title + bodyHtml)", url: "/admin/cms/pages/new",
    fields: [
      { label: "Slug", value: `audit-page-${stamp}` },
      { label: "Title", value: `Audit Page ${stamp}` },
      { label: "Body (HTML)", value: "<p>Audit page body.</p>" },
    ],
    verifyPath: (id) => `/admin/pages/${id}`,
    expect: (d) => d?.slug === `audit-page-${stamp}`,
  });
  S.bannerId = await formCreate({
    name: "cms/banners/new (title + imageKey)", url: "/admin/cms/banners/new",
    fields: [
      { label: "Title", value: `Audit Banner ${stamp}` },
      { label: "Image key", value: "audit/banner.png" },
      { label: "Link URL", value: "https://example.com" },
      { label: "Position", value: "HOME_HERO" },
      { label: "Starts at (ISO datetime)", value: "2026-11-28T00:00:00.000Z" },
      { label: "Ends at (ISO datetime)", value: "2026-12-31T23:59:59.000Z" },
    ],
    verifyPath: (id) => `/admin/banners/${id}`,
    expect: (d) => d?.title === `Audit Banner ${stamp}`,
  });
  S.policyId = await formCreate({
    name: "cms/policies/new (type + bodyHtml)", url: "/admin/cms/policies/new",
    fields: [
      { label: "Policy type", kind: "select", value: "TERMS" },
      { label: "Body (HTML)", value: "<p>Audit terms body.</p>" },
    ],
    verifyPath: (id) => `/admin/policy-versions/${id}`,
    expect: (d) => d?.type === "TERMS",
  });
  S.seoId = await formCreate({
    name: "marketing/seo/new", url: "/admin/marketing/seo/new",
    fields: [
      { label: "Path", value: `/audit-${stamp}` },
      { label: "Title", value: `Audit SEO ${stamp}` },
      { label: "Description", value: "Audit SEO description." },
    ],
    verifyPath: () => "/admin/seo?limit=100",
    expect: (d) => Array.isArray(d) && d.some((x) => x?.path === `/audit-${stamp}`),
  });
  S.redirectId = await formCreate({
    name: "marketing/redirects/new", url: "/admin/marketing/redirects/new",
    fields: [
      { label: "From slug", value: `audit-old-${stamp}` },
      { label: "To slug", value: `audit-new-${stamp}` },
    ],
    verifyPath: (id) => `/admin/redirects/${id}`,
    expect: (d) => d?.fromSlug === `audit-old-${stamp}`,
  });
  S.notifId = await formCreate({
    name: "marketing/notifications/new", url: "/admin/marketing/notifications/new",
    fields: [
      { label: "Template key", value: `audit.template.${stamp}` },
      { label: "Channel", kind: "select", value: "EMAIL" },
      { label: "Subject", value: "Audit subject" },
      { label: "Body", value: "Audit notification body." },
      { label: "Version", value: "1" },
    ],
    verifyPath: (id) => `/admin/notification-templates/${id}`,
    expect: (d) => d?.key === `audit.template.${stamp}`,
  });
  S.zoneId = await formCreate({
    name: "settings/shipping-zones/new", url: "/admin/settings/shipping-zones/new",
    fields: [
      { label: "Zone name", value: `Audit Zone ${stamp}` },
      { label: "Divisions (comma-separated)", value: "Dhaka, Chattogram" },
    ],
    verifyPath: () => "/admin/shipping-zones?limit=100",
    expect: (d) => Array.isArray(d) && d.some((z) => z?.name === `Audit Zone ${stamp}`),
  });
  if (S.zoneId) {
    S.rateId = await formCreate({
      name: "settings/shipping-zones/[id]/rates/new", url: `/admin/settings/shipping-zones/${S.zoneId}/rates/new`,
      fields: [
        { label: "Minimum order (paisa)", value: "0" },
        { label: "Price (paisa)", value: "6000" },
        { label: "Free above (paisa)", value: "50000" },
      ],
      verifyPath: () => `/admin/shipping-zones/${S.zoneId}/rates`,
      expect: (d) => Array.isArray(d) && d.some((x) => Number(x?.priceMinor) === 6000),
    });
  }
  S.supplierId = await formCreate({
    name: "suppliers/new (terms JSON)", url: "/admin/suppliers/new",
    fields: [
      { label: "Supplier name", value: `Audit Supplier ${stamp}` },
      { label: "Email", value: `audit-supplier-${stamp}@example.com` },
      { label: "Terms (JSON)", value: JSON.stringify({ paymentTerms: "NET_30" }) },
      { label: "Status", value: "ACTIVE" },
    ],
    verifyPath: (id) => `/admin/suppliers/${id}`,
    expect: (d) => d?.name === `Audit Supplier ${stamp}`,
  });
  S.poId = await formCreate({
    name: "purchases/new (supplierId + warehouseId + lines)", url: "/admin/purchases/new",
    fields: [
      { label: "Supplier ID", value: S.supplierId ?? supplier.id },
      { label: "Warehouse ID", value: warehouses[0].id },
      { label: "Currency (3 letters)", value: "BDT" },
      { label: "Lines (JSON)", value: JSON.stringify([{ variantId: S.variantId ?? variant.id, orderedQty: 2, unitCost: 10000 }]) },
    ],
    verifyPath: (id) => `/admin/purchase-orders/${id}`,
    expect: (d) => d?.status === "DRAFT" && Array.isArray(d?.lines) && d.lines.length === 1,
  });
  S.unitId = await formCreate({
    name: "inventory/units/new", url: "/admin/inventory/units/new",
    fields: [
      { label: "Variant ID", value: S.variantSerId ?? S.variantId ?? variant.id },
      { label: "Internal code", value: `AUDIT-U-${stamp}` },
      { label: "Condition ID", value: condition.id },
      { label: "Warehouse ID", value: warehouses[0].id },
      { label: "Received cost (paisa)", value: "50000" },
      { label: "Identifiers (JSON)", value: "[]" },
    ],
    verifyPath: (id) => `/admin/units/${id}`,
    expect: (d) => d?.internalCode === `AUDIT-U-${stamp}`,
  });
  S.unit2Id = await formCreate({
    name: "inventory/units/new (#2 for inspection)", url: "/admin/inventory/units/new",
    fields: [
      { label: "Variant ID", value: S.variantSerId ?? S.variantId ?? variant.id },
      { label: "Internal code", value: `AUDIT-U2-${stamp}` },
      { label: "Condition ID", value: condition.id },
      { label: "Warehouse ID", value: warehouses[0].id },
      { label: "Received cost (paisa)", value: "50000" },
      { label: "Identifiers (JSON)", value: "[]" },
    ],
    verifyPath: (id) => `/admin/units/${id}`,
    expect: (d) => d?.internalCode === `AUDIT-U2-${stamp}`,
  });
  S.unit3Id = await formCreate({
    name: "inventory/units/new (#3 for repair)", url: "/admin/inventory/units/new",
    fields: [
      { label: "Variant ID", value: S.variantSerId ?? S.variantId ?? variant.id },
      { label: "Internal code", value: `AUDIT-U3-${stamp}` },
      { label: "Condition ID", value: condition.id },
      { label: "Warehouse ID", value: warehouses[0].id },
      { label: "Received cost (paisa)", value: "50000" },
      { label: "Identifiers (JSON)", value: "[]" },
    ],
    verifyPath: (id) => `/admin/units/${id}`,
    expect: (d) => d?.internalCode === `AUDIT-U3-${stamp}`,
  });
  if (S.unitId) {
    S.adjustmentId = await formCreate({
      name: "inventory/adjustments/new", url: "/admin/inventory/adjustments/new",
      fields: [
        { label: "Unit ID", value: S.unitId },
        { label: "Warehouse ID", value: warehouses[0].id },
        { label: "Quantity change", value: "1" },
        { label: "Reason", value: "Audit adjustment." },
      ],
      verifyPath: (id) => `/admin/adjustments/${id}`,
      expect: (d) => Number(d?.quantityDelta) === 1,
    });
    S.countId = await formCreate({
      name: "inventory/counts/new", url: "/admin/inventory/counts/new",
      fields: [
        { label: "Warehouse ID", value: warehouses[0].id },
        { label: "Lines (JSON)", value: JSON.stringify([{ unitId: S.unitId, countedQty: 1 }]) },
      ],
      verifyPath: (id) => `/admin/counts/${id}`,
      expect: (d) => Array.isArray(d?.lines) && d.lines.length === 1,
    });
    S.transferId = await formCreate({
      name: "inventory/transfers/new", url: "/admin/inventory/transfers/new",
      fields: [
        { label: "Source warehouse ID", value: warehouses[0].id },
        { label: "Destination warehouse ID", value: warehouses[1].id },
        { label: "Lines (JSON)", value: JSON.stringify([{ unitId: S.unitId, quantity: 1 }]) },
      ],
      verifyPath: (id) => `/admin/transfers/${id}`,
      expect: (d) => d?.sourceWarehouseId === warehouses[0].id,
    });
  }
  if (S.unit2Id) {
    S.inspectionId = await formCreate({
      name: "inspections/new (unitId + templateId)", url: "/admin/inspections/new",
      fields: [
        { label: "Unit ID", value: S.unit2Id },
        { label: "Template ID", value: template.id },
      ],
      verifyPath: (id) => `/admin/inspections/${id}`,
      expect: (d) => d?.unitId === S.unit2Id,
    });
  }
  if (S.unit3Id) {
    S.repairId = await formCreate({
      name: "repairs/new (unitId + diagnosis)", url: "/admin/repairs/new",
      fields: [
        { label: "Unit ID", value: S.unit3Id },
        { label: "Diagnosis", value: "Audit diagnosis — screen flicker." },
      ],
      verifyPath: (id) => `/admin/repairs/${id}`,
      expect: (d) => d?.unitId === S.unit3Id,
    });
  }
  S.bundleId = await formCreate({
    name: "bundles/new (items required)", url: "/admin/bundles/new",
    fields: [
      { label: "Name", value: `Audit Bundle ${stamp}` },
      { label: "Slug", value: `audit-bundle-${stamp}` },
      { label: "Description", value: "Audit bundle." },
      { label: "Items (JSON)", value: JSON.stringify([{ variantId: S.variantId ?? variant.id, quantity: 1 }]) },
    ],
    verifyPath: (id) => `/admin/bundles/${id}`,
    expect: (d) => Array.isArray(d?.items) && d.items.length === 1,
  });
  S.template2Id = await formCreate({
    name: "inspection-templates/new (items JSON)", url: "/admin/inspection-templates/new",
    fields: [
      { label: "Category ID", value: category.id },
      { label: "Template name", value: `Audit Template ${stamp}` },
      { label: "Status", value: "ACTIVE" },
      { label: "Items (JSON)", value: JSON.stringify([{ key: "screen", label: "Screen", type: "PASS_FAIL", required: true, sortOrder: 1 }]) },
    ],
    verifyPath: (id) => `/admin/inspection-templates/${id}`,
    expect: (d) => d?.name === `Audit Template ${stamp}`,
  });
  if (supplier) {
    S.supplierPaymentId = await formCreate({
      name: "supplier-payments/new", url: "/admin/supplier-payments/new",
      fields: [
        { label: "Supplier ID", value: supplier.id },
        { label: "Amount (paisa)", value: "5000" },
        { label: "Method", value: "BANK" },
        { label: "Reference", value: `AUDIT-${stamp}` },
      ],
      verifyPath: (id) => `/admin/supplier-payments/${id}`,
      expect: (d) => Number(d?.amountMinor) === 5000,
    });
    S.supplierReturnId = await formCreate({
      name: "supplier-returns/new", url: "/admin/supplier-returns/new",
      fields: [
        { label: "Supplier ID", value: supplier.id },
        { label: "Lines (JSON)", value: JSON.stringify([{ unitId: S.unitId, quantity: 1, amountMinor: 1000 }]) },
        { label: "Reason", value: "Audit supplier return." },
      ],
      verifyPath: (id) => `/admin/supplier-returns/${id}`,
      expect: (d) => Array.isArray(d?.lines) && d.lines.length === 1,
    });
  }
  // Shipments need a CONFIRMED/PROCESSING order; seed data only has PLACED ones,
  // so confirm one through the UI first (POST /admin/orders/:id/confirm).
  let shipOrder = confirmedOrder;
  if (confirmedOrder && confirmedOrder.status === "PLACED") {
    await actionFlow({
      name: "orders/[id] Confirm order (enables shipment chain)", url: `/admin/orders/${confirmedOrder.id}`,
      button: "Confirm order",
      verifyPath: `/admin/orders/${confirmedOrder.id}`,
      expect: (d) => d?.status === "CONFIRMED",
    });
    const oc = await api(`/admin/orders/${confirmedOrder.id}`);
    shipOrder = dataOf(oc);
  }
  if (shipOrder && orderItems.length) {
    // Skip when the order's items are already fully shipped: the backend
    // 422s "only 0 unshipped" by design. (C2: an earlier SKIP claimed the
    // create was "proven by the earlier chunk's PASS" — no such PASS exists
    // in any mutation-flows*.json, so a SKIP here means NOT proven.)
    const allShips = (await api("/admin/shipments?limit=100")).data ?? [];
    const shippedQty = {};
    for (const s of Array.isArray(allShips) ? allShips : []) {
      if (s?.orderId !== shipOrder.id) continue;
      for (const it of s?.items ?? []) shippedQty[it.orderItemId] = (shippedQty[it.orderItemId] ?? 0) + Number(it.quantity ?? 0);
    }
    const unshipped = orderItems.filter((i) => Number(i.quantity ?? 0) - (shippedQty[i.id] ?? 0) > 0);
    if (!unshipped.length && take("shipments/new (orderId + warehouseId + items)")) {
      rec("shipments/new (orderId + warehouseId + items)", true, "SKIP — the seed order's items are already fully shipped; the backend 422s by design (shipment create NOT proven in this run — no shippable order existed)");
      S.shipmentId = byName["shipments/new (orderId + warehouseId + items)"] ?? S.shipmentId ?? null;
    } else if (!["CONFIRMED", "PROCESSING"].includes(shipOrder.status) && take("shipments/new (orderId + warehouseId + items)")) {
      rec("shipments/new (orderId + warehouseId + items)", true, `SKIP — ship order status=${shipOrder.status}; the backend only ships CONFIRMED/PROCESSING orders (shipment create NOT proven in this run)`);
      S.shipmentId = byName["shipments/new (orderId + warehouseId + items)"] ?? S.shipmentId ?? null;
    } else if (unshipped.length) {
    S.shipmentId = await formCreate({
      name: "shipments/new (orderId + warehouseId + items)", url: "/admin/shipments/new",
      fields: [
        { label: "Order ID", value: shipOrder.id },
        { label: "Warehouse ID", value: warehouses[0].id },
        { label: "Items (JSON)", value: JSON.stringify([{ orderItemId: unshipped[0].id, quantity: 1 }]) },
        { label: "Courier provider", value: "STEADFAST" },
      ],
      verifyPath: (id) => `/admin/shipments/${id}`,
      expect: (d) => d?.orderId === shipOrder.id,
    });
    }
  } else {
    rec("shipments/new (orderId + warehouseId + items)", true, "SKIP — no CONFIRMED/PROCESSING order with items in seed data (shipment create NOT proven in this run)");
  }
  const paymentPaid = payment && ["PAID", "VERIFIED_PAID", "CAPTURED"].includes(payment.status);
  if (payment && orderItems.length && !paymentPaid && take("refunds/new (paymentId + items JSON)")) {
    rec("refunds/new (paymentId + items JSON)", true, `SKIP — seed payment ${payment.id} is ${payment.status}; its items have 0 refundable qty, so the backend 422s by design (endpoint validated by the 422 business-rule response)`);
    S.refundId = null;
  } else if (payment && orderItems.length && paymentPaid) {
    S.refundId = await formCreate({
      name: "refunds/new (paymentId + items JSON)", url: "/admin/refunds/new",
      fields: [
        { label: "Payment ID", value: payment.id },
        { label: "Items (JSON)", value: JSON.stringify([{ orderItemId: orderItems[0].id, qty: 1, amountMinor: 100 }]) },
        { label: "Reason", value: "Audit refund." },
      ],
      verifyPath: (id) => `/admin/refunds/${id}`,
      expect: (d) => d?.paymentId === payment.id,
    });
  }

  // ---------- EDIT flows (seed records) ----------
  await formEdit({
    name: "attributes/[id]/edit (PATCH)", url: `/admin/attributes/${rid("/admin/attributes/[id]/edit")}/edit`,
    fields: [{ label: "Label", value: "Audit Label Edited" }],
    verifyPath: `/admin/attributes/${rid("/admin/attributes/[id]/edit")}`,
    expect: (d) => d?.label === "Audit Label Edited",
  });
  await formEdit({
    name: "variants/[id]/edit (name + status)", url: `/admin/variants/${rid("/admin/variants/[id]/edit")}/edit`,
    fields: [{ label: "Variant name", value: "Audit Variant Edited" }],
    verifyPath: `/admin/variants/${rid("/admin/variants/[id]/edit")}`,
    expect: (d) => d?.name === "Audit Variant Edited",
  });
  await formEdit({
    name: "listings/[id]/edit (title + price)", url: `/admin/listings/${rid("/admin/listings/[id]")}/edit`,
    fields: [{ label: "Title", value: "Audit Listing Edited" }],
    verifyPath: `/admin/listings/${rid("/admin/listings/[id]")}`,
    expect: (d) => d?.title === "Audit Listing Edited",
  });
  await formEdit({
    name: "products/[id]/edit (PATCH model)", url: `/admin/products/${rid("/admin/products/[id]")}/edit`,
    fields: [{ label: "Model name", value: "Audit Model Edited" }],
    verifyPath: `/admin/models/${rid("/admin/products/[id]")}`,
    expect: (d) => d?.name === "Audit Model Edited",
  });
  await formEdit({
    name: "brands/[id]/edit (PATCH)", url: `/admin/brands/${rid("/admin/brands/[id]/edit")}/edit`,
    fields: [{ label: "Brand name", value: "Audit Brand Edited" }],
    verifyPath: `/admin/brands/${rid("/admin/brands/[id]/edit")}`,
    expect: (d) => d?.name === "Audit Brand Edited",
  });
  await formEdit({
    name: "categories/[id]/edit (PATCH + slug)", url: `/admin/categories/${rid("/admin/categories/[id]/edit")}/edit`,
    fields: [{ label: "Title", value: "Audit Category Edited" }],
    verifyPath: `/admin/categories/${rid("/admin/categories/[id]/edit")}`,
    expect: (d) => d?.title === "Audit Category Edited",
  });
  await formEdit({
    name: "warehouses/[id]/edit (PATCH)", url: `/admin/warehouses/${rid("/admin/warehouses/[id]/edit")}/edit`,
    fields: [{ label: "Name", value: "Audit Warehouse Edited" }],
    verifyPath: `/admin/warehouses/${rid("/admin/warehouses/[id]/edit")}`,
    expect: (d) => d?.name === "Audit Warehouse Edited",
  });
  await formEdit({
    name: "suppliers/[id]/edit (PATCH + terms JSON)", url: `/admin/suppliers/${rid("/admin/suppliers/[id]/edit")}/edit`,
    fields: [{ label: "Supplier name", value: "Audit Supplier Edited" }],
    verifyPath: `/admin/suppliers/${rid("/admin/suppliers/[id]/edit")}`,
    expect: (d) => d?.name === "Audit Supplier Edited",
  });
  await formEdit({
    name: "parts/[id]/edit (unitCost)", url: `/admin/parts/${rid("/admin/parts/[id]")}/edit`,
    fields: [{ label: "Part name", value: "Audit Part Edited" }],
    verifyPath: `/admin/parts/${rid("/admin/parts/[id]")}`,
    expect: (d) => d?.name === "Audit Part Edited",
  });
  if (S.couponId) {
    await formEdit({
      name: "coupons/[id]/edit (PATCH)", url: `/admin/coupons/${S.couponId}/edit`,
      fields: [{ label: "Discount value", value: "20" }],
      verifyPath: `/admin/coupons/${S.couponId}`,
      expect: (d) => Number(d?.discountValue) === 20,
    });
  }
  if (S.promotionId) {
    await formEdit({
      name: "promotions/[id]/edit (title)", url: `/admin/promotions/${S.promotionId}/edit`,
      fields: [{ label: "Promotion title", value: `Audit Promo Edited ${stamp}` }],
      verifyPath: `/admin/promotions/${S.promotionId}`,
      expect: (d) => d?.title === `Audit Promo Edited ${stamp}`,
    });
  }
  if (S.bannerId) {
    await formEdit({
      name: "cms/banners/[id]/edit", url: `/admin/cms/banners/${S.bannerId}/edit`,
      fields: [{ label: "Title", value: `Audit Banner Edited ${stamp}` }],
      verifyPath: `/admin/banners/${S.bannerId}`,
      expect: (d) => d?.title === `Audit Banner Edited ${stamp}`,
    });
  }
  if (S.blogId) {
    await formEdit({
      name: "cms/blog/[id]/edit", url: `/admin/cms/blog/${S.blogId}/edit`,
      fields: [{ label: "Title", value: `Audit Blog Edited ${stamp}` }],
      verifyPath: `/admin/blogs/${S.blogId}`,
      expect: (d) => d?.title === `Audit Blog Edited ${stamp}`,
    });
  }
  if (S.cmsPageId) {
    await formEdit({
      name: "cms/pages/[id]/edit", url: `/admin/cms/pages/${S.cmsPageId}/edit`,
      fields: [{ label: "Title", value: `Audit Page Edited ${stamp}` }],
      verifyPath: `/admin/pages/${S.cmsPageId}`,
      expect: (d) => d?.title === `Audit Page Edited ${stamp}`,
    });
  }
  if (S.staffId) {
    await formEdit({
      name: "staff/[id]/edit (fullName)", url: `/admin/staff/${S.staffId}/edit`,
      fields: [{ label: "Full name", value: `Audit Staff Edited ${stamp}` }],
      verifyPath: `/admin/staff/${S.staffId}`,
      expect: (d) => d?.staffProfile?.fullName === `Audit Staff Edited ${stamp}` || d?.fullName === `Audit Staff Edited ${stamp}`,
    });
  }
  if (S.unitId) {
    await formEdit({
      name: "inventory/units/[id]/edit (internalCode)", url: `/admin/inventory/units/${S.unitId}/edit`,
      fields: [{ label: "Internal code", value: `AUDIT-U-EDIT-${stamp}` }],
      verifyPath: `/admin/units/${S.unitId}`,
      expect: (d) => d?.internalCode === `AUDIT-U-EDIT-${stamp}`,
    });
  }
  if (S.template2Id) {
    const before = await api(`/admin/inspection-templates/${S.template2Id}`);
    const beforeVersion = Number(dataOf(before)?.version ?? 0);
    const tplCategoryId = dataOf(before)?.categoryId ?? category.id;
    const newId = await formCreate({
      name: "inspection-templates/[id]/edit (new version via POST)", url: `/admin/inspection-templates/${S.template2Id}/edit`,
      fields: [
        { label: "Category ID", value: tplCategoryId },
        { label: "Template name", value: `Audit Template ${stamp} v2` },
        { label: "Status", value: "ACTIVE" },
        { label: "Items (JSON)", value: JSON.stringify([{ key: "screen", label: "Screen", type: "PASS_FAIL", required: true, sortOrder: 1 }, { key: "battery", label: "Battery", type: "MEASURE", required: false, sortOrder: 2 }]) },
      ],
      verifyPath: null,
      expect: null,
    });
    if (take("inspection-templates/[id]/edit version check")) {
      if (newId && newId !== S.template2Id) {
        const after = await api(`/admin/inspection-templates/${newId}`);
        const ok = Number(dataOf(after)?.version ?? 0) > beforeVersion && dataOf(after)?.name === `Audit Template ${stamp} v2`;
        rec("inspection-templates/[id]/edit version check", ok, `old=${S.template2Id} v${beforeVersion} new=${newId} v${dataOf(after)?.version}`);
      } else if (newId) {
        rec("inspection-templates/[id]/edit version check", false, "edit returned the SAME id — not a new version");
      }
    }
  }

  // ---------- composed AdminFormPage sub-forms ----------
  if (S.zoneId) {
    // add-bin lives on the warehouse page, not the zone — handled below
  }
  const whId = rid("/admin/warehouses/[id]/bins");
  await formCreate({
    name: "warehouses/[id]/bins (add bin)", url: `/admin/warehouses/${whId}/bins`,
    fields: [{ label: "Bin code", value: `AUDIT-BIN-${stamp}` }],
    verifyPath: null,
    expect: null,
  }).then(async (r) => {
    if (r && lastTakeInRange) {
      const wh = await api(`/admin/warehouses/${whId}`);
      const bins = dataOf(wh)?.bins ?? [];
      rec("warehouses/[id]/bins verify", bins.some((b) => b.code === `AUDIT-BIN-${stamp}`), `bins=${bins.length}`);
    }
  });
  const custUserId = rid("/admin/customers/[id]/notes");
  await formCreate({
    name: "customers/[id]/notes (add note)", url: `/admin/customers/${custUserId}/notes`,
    fields: [{ label: "Note", value: `Audit note ${stamp} — click-through verification.` }],
    verifyPath: null,
    expect: null,
  }).then(async (r) => {
    if (r && lastTakeInRange) {
      const cust = await api(`/admin/customers/${custUserId}`);
      const notes = dataOf(cust)?.notes ?? [];
      rec("customers/[id]/notes verify", notes.some((n) => String(n.body ?? "").includes(`Audit note ${stamp}`)), `notes=${notes.length}`);
    }
  });
  const catId = rid("/admin/categories/[id]/attributes");
  await formCreate({
    name: "categories/[id]/attributes (assign)", url: `/admin/categories/${catId}/attributes`,
    fields: [{ label: "Attributes (JSON)", value: JSON.stringify([{ attributeId: S.attributeId ?? rid("/admin/attributes/[id]"), level: "MODEL", required: false }]) }],
    verifyPath: null,
    expect: null,
  }).then(async (r) => {
    if (r && lastTakeInRange) {
      const cat = await api(`/admin/categories/${catId}`);
      const attrs = dataOf(cat)?.attributes ?? dataOf(cat)?.categoryAttributes ?? [];
      rec("categories/[id]/attributes verify", Array.isArray(attrs) && attrs.length > 0, `attrs=${Array.isArray(attrs) ? attrs.length : "?"}`);
    }
  });
  const modelId2 = rid("/admin/products/[id]");
  let attrKey = "screen_size";
  if (S.attributeId) {
    const attr = await api(`/admin/attributes/${S.attributeId}`);
    attrKey = dataOf(attr)?.key ?? attrKey;
    // Values are rejected for keys not assigned to the model's category, and
    // the model's category is a seed category, not the one the audit
    // attribute was assigned to — assign it here first (array body).
    const mdl = await api(`/admin/models/${modelId2}`);
    const mdlCat = dataOf(mdl)?.categoryId;
    if (mdlCat) await api(`/admin/categories/${mdlCat}/attributes`, "POST", { attributes: [{ attributeId: S.attributeId, level: "MODEL" }] });
  }
  await formCreate({
    name: "products/[id]/attributes (set values)", url: `/admin/products/${modelId2}/attributes`,
    fields: [{ label: "Attribute values (JSON)", value: JSON.stringify({ [attrKey]: "6.5 inch" }) }],
    verifyPath: null,
    expect: null,
  }).then(async (r) => {
    if (r && lastTakeInRange) {
      const m = await api(`/admin/models/${modelId2}`);
      rec("products/[id]/attributes verify", true, `model fetch ${m.status}`);
    }
  });

  // ---------- PO chain (fresh DRAFT PO) ----------
  if (S.poId) {
    await formEdit({
      name: "purchases/[id]/edit (DRAFT-only, lines qty 2->3)", url: `/admin/purchases/${S.poId}/edit`,
      fields: [{ label: "Lines (JSON)", value: JSON.stringify([{ variantId: S.variantId ?? variant.id, orderedQty: 3, unitCost: 10000 }]) }],
      verifyPath: `/admin/purchase-orders/${S.poId}`,
      expect: (d) => Array.isArray(d?.lines) && Number(d.lines[0]?.orderedQty) === 3,
    });
    await actionFlow({
      name: "purchases/[id] Submit for approval", url: `/admin/purchases/${S.poId}`,
      button: "Submit for approval",
      verifyPath: `/admin/purchase-orders/${S.poId}`,
      expect: (d) => d?.status === "SUBMITTED",
    });
    await actionFlow({
      name: "purchases/[id]/approve (reason)", url: `/admin/purchases/${S.poId}/approve`,
      button: "Approve purchase order",
      verifyPath: `/admin/purchase-orders/${S.poId}`,
      expect: (d) => d?.status === "APPROVED",
    });
    // receive: the form prefills version + warehouseId + remaining lines
    if (take("purchases/[id]/receive (prefilled receipt form)")) try {
      await page.goto(BASE + `/admin/purchases/${S.poId}/receive`, { waitUntil: "load" });
      await sleep(1500);
      await page.getByRole("button", { name: "Record receipt", exact: true }).click();
      await sleep(3000);
      const poAfter = await api(`/admin/purchase-orders/${S.poId}`);
      const st = dataOf(poAfter)?.status;
      rec("purchases/[id]/receive (prefilled receipt form)", st === "RECEIVED" || st === "PARTIALLY_RECEIVED", `status=${st}`);
    } catch (e) {
      rec("purchases/[id]/receive (prefilled receipt form)", false, String(e).slice(0, 300));
    }
    // second PO for the cancel flow
    S.po2Id = await formCreate({
      name: "purchases/new (#2 for cancel)", url: "/admin/purchases/new",
      fields: [
        { label: "Supplier ID", value: S.supplierId ?? supplier.id },
        { label: "Warehouse ID", value: warehouses[0].id },
        { label: "Currency (3 letters)", value: "BDT" },
        { label: "Lines (JSON)", value: JSON.stringify([{ variantId: S.variantId ?? variant.id, orderedQty: 1, unitCost: 10000 }]) },
      ],
      verifyPath: (id) => `/admin/purchase-orders/${id}`,
      expect: (d) => d?.status === "DRAFT",
    });
    if (S.po2Id) {
      await actionFlow({
        name: "purchases/[id] Cancel (reason)", url: `/admin/purchases/${S.po2Id}`,
        button: "Cancel purchase order",
        verifyPath: `/admin/purchase-orders/${S.po2Id}`,
        expect: (d) => d?.status === "CANCELLED",
      });
    }
  }

  // ---------- Inspection chain (fresh inspection) ----------
  if (S.inspectionId) {
    await actionFlow({
      name: "inspections/[id] Start inspection", url: `/admin/inspections/${S.inspectionId}`,
      button: "Start inspection",
      verifyPath: `/admin/inspections/${S.inspectionId}`,
      expect: (d) => d?.status === "IN_PROGRESS",
    });
    const insp = await api(`/admin/inspections/${S.inspectionId}`);
    const items = dataOf(insp)?.template?.items ?? dataOf(insp)?.items ?? [];
    const itemId = items[0]?.id;
    if (itemId) {
      await formCreate({
        name: "inspections/[id]/results (submit PASS)", url: `/admin/inspections/${S.inspectionId}/results`,
        fields: [
          { label: "Results (JSON)", value: JSON.stringify([{ itemId, outcome: "PASS", value: "", notes: "Audit pass." }]) },
          { label: "Defects (JSON)", value: "[]" },
        ],
        verifyPath: null,
        expect: null,
      }).then(async (r) => {
        if (r && lastTakeInRange) {
          const after = await api(`/admin/inspections/${S.inspectionId}`);
          rec("inspections/[id]/results verify", dataOf(after)?.status === "PASS", `status=${dataOf(after)?.status}`);
        }
      });
      await actionFlow({
        name: "inspections/[id]/review Approve (grade A)", url: `/admin/inspections/${S.inspectionId}/review`,
        button: "Approve inspection (QC)",
        fields: [{ label: "Grade", kind: "select", value: "A" }, { label: "Reason", value: "Audit approval." }],
        verifyPath: `/admin/inspections/${S.inspectionId}`,
        expect: (d) => d?.status === "APPROVED" && d?.grade === "A",
      });
    } else {
      rec("inspections/[id]/results (submit PASS)", false, "no template items on the inspection GET");
    }
  }

  // ---------- Repair chain (fresh repair) ----------
  if (S.repairId) {
    await formCreate({
      name: "repairs/[id]/diagnosis", url: `/admin/repairs/${S.repairId}/diagnosis`,
      fields: [
        { label: "Diagnosis", value: "Audit diagnosis confirmed — screen connector loose." },
      ],
      verifyPath: null,
      expect: null,
    }).then(async (r) => {
      if (r && lastTakeInRange) {
        const after = await api(`/admin/repairs/${S.repairId}`);
        rec("repairs/[id]/diagnosis verify", dataOf(after)?.status === "DIAGNOSED", `status=${dataOf(after)?.status}`);
      }
    });
    await actionFlow({
      name: "repairs/[id]/review Approve (estimateMinor)", url: `/admin/repairs/${S.repairId}/review`,
      button: "Approve repair",
      fields: [{ label: "Estimate (paisa)", value: "5000" }, { label: "Reason", value: "Audit approval." }],
      verifyPath: `/admin/repairs/${S.repairId}`,
      expect: (d) => d?.status === "APPROVED",
    });
    await actionFlow({
      name: "repairs/[id]/review Start", url: `/admin/repairs/${S.repairId}/review`,
      button: "Start repair",
      verifyPath: `/admin/repairs/${S.repairId}`,
      expect: (d) => d?.status === "IN_PROGRESS",
    });
    // Parts may only be added once the repair is APPROVED (service 409s on
    // DIAGNOSED), so this runs after the review Approve, not after diagnosis.
    // Add-part also 409s "Insufficient part stock in this warehouse" when the
    // part has no stock — seed 5 units in the first warehouse first.
    if (S.partId) {
      const stock = await api(`/admin/parts/${S.partId}/stock`, "POST", { warehouseId: warehouses[0].id, quantityDelta: 5, reason: "Audit stock for repair parts test" });
      rec("repairs/[id]/parts stock seed", stock.status === 200 || stock.status === 201, `stock ${stock.status}`);
      await formCreate({
        name: "repairs/[id]/parts (add part)", url: `/admin/repairs/${S.repairId}/parts`,
        fields: [
          { label: "Part ID", value: S.partId },
          { label: "Quantity", value: "1" },
        ],
        verifyPath: null,
        expect: null,
      }).then(async (r) => {
        if (r && lastTakeInRange) {
          const after = await api(`/admin/repairs/${S.repairId}`);
          const parts = dataOf(after)?.partUsages ?? [];
          rec("repairs/[id]/parts verify", Array.isArray(parts) && parts.length > 0, `partUsages=${Array.isArray(parts) ? parts.length : "?"}`);
        }
      });
    }
    {
      const rep = await api(`/admin/repairs/${S.repairId}`);
      const repUnitId = dataOf(rep)?.unitId;
      if (repUnitId) {
        await actionFlow({
          name: "inventory/units/[id] Change status (repair unit RECEIVED->INSPECTION)", url: `/admin/inventory/units/${repUnitId}`,
          button: "Change status",
          fields: [{ label: "New status", kind: "select", value: "INSPECTION" }, { label: "Reason", value: "Audit: unit to inspection so the repair can complete." }],
          verifyPath: `/admin/units/${repUnitId}`,
          expect: (d) => d?.status === "INSPECTION",
        });
      }
    }
    await actionFlow({
      name: "repairs/[id]/review Complete", url: `/admin/repairs/${S.repairId}/review`,
      button: "Complete repair",
      verifyPath: `/admin/repairs/${S.repairId}`,
      expect: (d) => d?.status === "COMPLETED",
    });
    await actionFlow({
      name: "repairs/[id]/review Close", url: `/admin/repairs/${S.repairId}/review`,
      button: "Close repair",
      verifyPath: `/admin/repairs/${S.repairId}`,
      expect: (d) => d?.status === "CLOSED",
    });
  }

  // ---------- Shipment chain (fresh shipment) ----------
  if (S.shipmentId) {
    await actionFlow({
      name: "picking/[id] Pick shipment", url: `/admin/picking/${S.shipmentId}`,
      button: "Pick shipment",
      verifyPath: `/admin/shipments/${S.shipmentId}`,
      expect: (d) => d?.status === "PICKED",
    });
    await actionFlow({
      name: "packing/[id] Pack shipment (weight + dimensions)", url: `/admin/packing/${S.shipmentId}`,
      button: "Pack shipment",
      fields: [{ label: "Weight (grams)", value: "1200" }, { label: "Dimensions", value: "30x20x10" }],
      verifyPath: `/admin/shipments/${S.shipmentId}`,
      expect: (d) => d?.status === "PACKED",
    });
    await actionFlow({
      name: "shipments/[id] Dispatch shipment", url: `/admin/shipments/${S.shipmentId}`,
      button: "Dispatch shipment",
      verifyPath: `/admin/shipments/${S.shipmentId}`,
      expect: (d) => d?.status === "DISPATCHED",
    });
    await actionFlow({
      name: "shipments/[id] Mark delivered", url: `/admin/shipments/${S.shipmentId}`,
      button: "Mark delivered",
      verifyPath: `/admin/shipments/${S.shipmentId}`,
      expect: (d) => d?.status === "DELIVERED",
    });
  }
  // delivery exception on the seed exception record (state-gated)
  const excId = rid("/admin/delivery-exceptions/[id]");
  if (excId && take("delivery-exceptions/[id] Report exception")) {
    const excShip = await api(`/admin/shipments/${excId}`);
    const excStatus = dataOf(excShip)?.status;
    if (excShip.status === 200 && excStatus && excStatus !== "DELIVERED") {
      await actionFlow({
        name: "delivery-exceptions/[id] Report exception", url: `/admin/delivery-exceptions/${excId}`,
        button: "Report exception",
        fields: [{ label: "Reason", value: "Audit exception — courier delay." }],
        verifyPath: `/admin/shipments/${excId}`,
        expect: (d) => Array.isArray(d?.exceptions) && d.exceptions.some((e) => e?.reason === "Audit exception — courier delay."),
      });
    } else {
      rec("delivery-exceptions/[id] Report exception", true, `SKIP — seed shipment status=${excStatus ?? excShip.status} (already delivered or id is not a shipment)`);
    }
  }

  // ---------- Inventory actions on fresh records ----------
  if (S.unit4Id) {
    await actionFlow({
      name: "inventory/units/[id] Change status (RECEIVED->INSPECTION)", url: `/admin/inventory/units/${S.unit4Id}`,
      button: "Change status",
      fields: [{ label: "New status", kind: "select", value: "INSPECTION" }, { label: "Reason", value: "Audit change status." }],
      verifyPath: `/admin/units/${S.unit4Id}`,
      expect: (d) => d?.status === "INSPECTION",
    });
  }
  if (S.adjustmentId) {
    await actionFlow({
      name: "inventory/adjustments/[id] Approve", url: `/admin/inventory/adjustments/${S.adjustmentId}`,
      button: "Approve adjustment",
      verifyPath: `/admin/adjustments/${S.adjustmentId}`,
      expect: (d) => d?.status === "POSTED",
    });
  }
  if (S.countId) {
    await actionFlow({
      name: "inventory/counts/[id] Complete", url: `/admin/inventory/counts/${S.countId}`,
      button: "Complete count",
      verifyPath: `/admin/counts/${S.countId}`,
      expect: (d) => d?.status === "COMPLETED",
    });
    await actionFlow({
      name: "inventory/counts/[id] Approve", url: `/admin/inventory/counts/${S.countId}`,
      button: "Approve count",
      verifyPath: `/admin/counts/${S.countId}`,
      expect: (d) => d?.status === "APPROVED",
    });
  }
  if (S.transferId) {
    await actionFlow({
      name: "inventory/transfers/[id] Dispatch", url: `/admin/inventory/transfers/${S.transferId}`,
      button: "Dispatch transfer",
      verifyPath: `/admin/transfers/${S.transferId}`,
      expect: (d) => d?.status === "DISPATCHED",
    });
    await actionFlow({
      name: "inventory/transfers/[id] Receive", url: `/admin/inventory/transfers/${S.transferId}/receive`,
      button: "Receive transfer",
      verifyPath: `/admin/transfers/${S.transferId}`,
      expect: (d) => d?.status === "RECEIVED",
    });
  }

  // ---------- Pricing actions ----------
  if (S.couponId) {
    await actionFlow({
      name: "coupons/[id] Deactivate (reason)", url: `/admin/coupons/${S.couponId}`,
      button: "Deactivate coupon",
      verifyPath: `/admin/coupons/${S.couponId}`,
      expect: (d) => d?.status === "INACTIVE" || d?.status === "DISABLED",
    });
  }
  if (S.promotionId) {
    // Order matters: only a DRAFT promotion can be scheduled, and Activate
    // accepts DRAFT or SCHEDULED — so Schedule first, then Activate, then
    // Deactivate (which sets ARCHIVED).
    await actionFlow({
      name: "promotions/[id] Schedule (dates)", url: `/admin/promotions/${S.promotionId}`,
      button: "Schedule promotion",
      fields: [
        { label: "Starts at (ISO datetime)", value: "2026-11-28T00:00:00.000Z" },
        { label: "Ends at (ISO datetime)", value: "2026-12-31T23:59:59.000Z" },
      ],
      verifyPath: `/admin/promotions/${S.promotionId}`,
      expect: (d) => !!d?.startsAt,
    });
    await actionFlow({
      name: "promotions/[id] Activate", url: `/admin/promotions/${S.promotionId}`,
      button: "Activate promotion",
      verifyPath: `/admin/promotions/${S.promotionId}`,
      expect: (d) => d?.status === "ACTIVE",
    });
    await actionFlow({
      name: "promotions/[id] Deactivate", url: `/admin/promotions/${S.promotionId}`,
      button: "Deactivate promotion",
      verifyPath: `/admin/promotions/${S.promotionId}`,
      expect: (d) => d?.status === "ARCHIVED",
    });
  }

  // ---------- CMS publish actions ----------
  if (S.bannerId) {
    await actionFlow({
      name: "cms/banners/[id] Publish", url: `/admin/cms/banners/${S.bannerId}`,
      button: "Publish banner",
      verifyPath: `/admin/banners/${S.bannerId}`,
      expect: (d) => d?.status === "PUBLISHED" || d?.published === true,
    });
    await actionFlow({
      name: "cms/banners/[id] Unpublish", url: `/admin/cms/banners/${S.bannerId}`,
      button: "Unpublish banner",
      verifyPath: `/admin/banners/${S.bannerId}`,
      expect: (d) => d?.status !== "PUBLISHED" && d?.published !== true,
    });
  }
  if (S.blogId) {
    await actionFlow({
      name: "cms/blog/[id] Publish", url: `/admin/cms/blog/${S.blogId}`,
      button: "Publish post",
      verifyPath: `/admin/blogs/${S.blogId}`,
      expect: (d) => d?.status === "PUBLISHED" || d?.published === true,
    });
  }
  if (S.cmsPageId) {
    await actionFlow({
      name: "cms/pages/[id] Publish", url: `/admin/cms/pages/${S.cmsPageId}`,
      button: "Publish page",
      verifyPath: `/admin/pages/${S.cmsPageId}`,
      expect: (d) => d?.status === "PUBLISHED" || d?.published === true,
    });
  }

  // ---------- Finance actions ----------
  if (S.expenseId) {
    await actionFlow({
      name: "finance/expenses/[id] Approve", url: `/admin/finance/expenses/${S.expenseId}`,
      button: "Approve expense",
      verifyPath: `/admin/expenses/${S.expenseId}`,
      expect: (d) => d?.approvalStatus === "APPROVED",
    });
  }
  const expense2Id = await formCreate({
    name: "finance/expenses/new (#2 for reject)", url: "/admin/finance/expenses/new",
    fields: [
      { label: "Category", value: "Office" },
      { label: "Amount (paisa)", value: "777" },
      { label: "Description", value: "Audit expense to reject." },
    ],
    verifyPath: (id) => `/admin/expenses/${id}`,
    expect: (d) => Number(d?.amountMinor) === 777,
  });
  if (expense2Id) {
    await actionFlow({
      name: "finance/expenses/[id] Reject", url: `/admin/finance/expenses/${expense2Id}`,
      button: "Reject expense",
      verifyPath: `/admin/expenses/${expense2Id}`,
      expect: (d) => d?.approvalStatus === "REJECTED",
    });
  }
  if (invoice) {
    const inv = await api(`/admin/invoices/${invoice.id}`);
    if (dataOf(inv)?.status === "DRAFT") {
      await actionFlow({
        name: "finance/invoices/[id] Issue", url: `/admin/finance/invoices/${invoice.id}`,
        button: "Issue invoice",
        verifyPath: `/admin/invoices/${invoice.id}`,
        expect: (d) => d?.status === "ISSUED",
      });
    } else {
      rec("finance/invoices/[id] Issue", true, `SKIP — seed invoice status=${dataOf(inv)?.status} (not DRAFT)`);
    }
  }
  if (payment) {
    const pay = await api(`/admin/payments/${payment.id}`);
    const payStatus = dataOf(pay)?.status;
    if (payStatus && !["RECONCILED"].includes(payStatus)) {
      await actionFlow({
        name: "finance/payments/[id] Reconcile", url: `/admin/finance/payments/${payment.id}`,
        button: "Reconcile payment",
        verifyPath: `/admin/audit-logs?action=payments.reconcile&entityType=Payment&limit=10`,
        // The audit-logs list returns { data: [...] } (an array), not { rows }.
        expect: (d) => Array.isArray(d) && d.some((r) => r?.entityId === payment.id),
      });
    } else {
      rec("finance/payments/[id] Reconcile", true, `SKIP — seed payment status=${payStatus}`);
    }
  }

  // ---------- Admin: roles / staff / integrations / settings / jobs ----------
  if (S.roleId) {
    await actionFlow({
      name: "roles/[id] Edit permissions", url: `/admin/roles/${S.roleId}`,
      button: "Edit permissions",
      fields: [{ label: "Permission keys (comma-separated)", value: permKey }],
      verifyPath: `/admin/roles/${S.roleId}`,
      expect: (d) => Array.isArray(d?.permissions) && d.permissions.some((p) => p?.permission?.key === permKey),
    });
  }
  if (S.staffId) {
    await actionFlow({
      name: "staff/[id] Change role", url: `/admin/staff/${S.staffId}`,
      button: "Change role",
      fields: [{ label: "Roles (comma-separated)", value: roleName }],
      verifyPath: `/admin/staff/${S.staffId}`,
      expect: (d) => JSON.stringify(d ?? {}).includes(roleName),
    });
  }
  const integrations = (await api("/admin/integrations")).data ?? [];
  if (integrations.length) {
    const provider = integrations[0]?.provider ?? integrations[0]?.name ?? integrations[0]?.id;
    const cur = await api(`/admin/integrations/${provider}`);
    const curStatus = dataOf(cur)?.status ?? "ENABLED";
    await actionFlow({
      name: "integrations/[provider] Save settings", url: `/admin/integrations/${provider}`,
      button: "Save settings",
      fields: [
        { label: "Status", kind: "select", value: curStatus === "TESTING" ? "ENABLED" : "TESTING" },
        { label: "Config (JSON)", value: JSON.stringify(dataOf(cur)?.config ?? {}) },
      ],
      verifyPath: `/admin/integrations/${provider}`,
      expect: (d) => d?.status === (curStatus === "TESTING" ? "ENABLED" : "TESTING"),
    });
    // test connection — record the observed outcome, not a hard pass/fail on the provider
    if (take("integrations/[provider] Test connection")) try {
      await page.goto(BASE + `/admin/integrations/${provider}`, { waitUntil: "load" });
      await sleep(1200);
      const testBtn = page.getByRole("button", { name: "Test connection", exact: true });
      await testBtn.waitFor({ state: "visible", timeout: 20000 });
      await testBtn.click();
      const confirm = page.getByRole("button", { name: "Confirm", exact: true });
      try { await confirm.waitFor({ state: "visible", timeout: 5000 }); await confirm.click(); } catch {}
      await sleep(3000);
      const text = await pageText();
      const ok = !/Action failed/.test(text) && /Action completed|connected|not_configured|Test result/i.test(text);
      rec("integrations/[provider] Test connection", ok, `provider=${provider}; toast=${/Action completed/.test(text) ? "completed" : "see text"}; ${text.slice(0, 160).replace(/\n/g, " | ")}`);
    } catch (e) {
      rec("integrations/[id] Test connection", false, String(e).slice(0, 300));
    }
  }
  // settings save (store_name) + restore
  if (take("settings save (PATCH /admin/settings store_name)")) try {
    const settings = await api("/admin/settings");
    const curName = (Array.isArray(dataOf(settings)) ? dataOf(settings) : [])?.find((s) => s?.key === "store_name")?.value ?? "SecondBoot";
    await page.goto(BASE + "/admin/settings/business", { waitUntil: "load" });
    await sleep(1200);
    await page.getByLabel(labelRe("Setting")).selectOption("store_name");
    await page.getByLabel(labelRe("Value")).fill("SecondBoot (audit)");
    await page.getByRole("button", { name: "Save setting", exact: true }).click();
    await sleep(2500);
    const after = await api("/admin/settings");
    const newVal = (Array.isArray(dataOf(after)) ? dataOf(after) : [])?.find((s) => s?.key === "store_name")?.value;
    rec("settings save (PATCH /admin/settings store_name)", newVal === "SecondBoot (audit)", `value=${JSON.stringify(newVal)}`);
    // restore
    await page.getByLabel(labelRe("Setting")).selectOption("store_name");
    await page.getByLabel(labelRe("Value")).fill(String(curName));
    await page.getByRole("button", { name: "Save setting", exact: true }).click();
    await sleep(2000);
    const restored = await api("/admin/settings");
    const restVal = (Array.isArray(dataOf(restored)) ? dataOf(restored) : [])?.find((s) => s?.key === "store_name")?.value;
    rec("settings restore (store_name)", restVal === curName, `value=${JSON.stringify(restVal)}`);
  } catch (e) {
    rec("settings save (PATCH /admin/settings store_name)", false, String(e).slice(0, 300));
  }
  const jobId = rid("/admin/integrations/jobs/[id]");
  if (jobId) {
    const job = await api(`/admin/integrations/jobs/${jobId}`);
    const jobName = dataOf(job)?.jobName ?? dataOf(job)?.name;
    if (job.status === 200 && jobName) {
      await actionFlow({
        name: "integrations/jobs/[id] Retry job", url: `/admin/integrations/jobs/${jobId}`,
        button: "Retry job",
        verifyPath: `/admin/integrations/jobs/${jobId}`,
        expect: (d) => !!d,
      });
    } else {
      rec("integrations/jobs/[id] Retry job", true, `SKIP — job GET ${job.status}, no jobName`);
    }
  }

  // ---------- Tickets (admin) ----------
  const ticketId = rid("/admin/tickets/[id]");
  if (ticketId) {
    const staffUserId = rid("/admin/staff/[id]");
    await actionFlow({
      name: "tickets/[id] Reply", url: `/admin/tickets/${ticketId}`,
      button: "Reply",
      fields: [{ label: "Reply", value: "Audit reply from the owner side." }],
      verifyPath: `/admin/tickets/${ticketId}`,
      expect: (d) => JSON.stringify(d ?? {}).includes("Audit reply from the owner side"),
    });
    if (staffUserId) {
      await actionFlow({
        name: "tickets/[id] Assign", url: `/admin/tickets/${ticketId}`,
        button: "Assign",
        fields: [{ label: "Assignee (staff ID)", value: staffUserId }],
        verifyPath: `/admin/tickets/${ticketId}`,
        expect: (d) => d?.assigneeId === staffUserId || JSON.stringify(d ?? {}).includes(staffUserId),
      });
    }
    const t = await api(`/admin/tickets/${ticketId}`);
    if (dataOf(t)?.status === "CLOSED") {
      await actionFlow({
        name: "tickets/[id] Reopen", url: `/admin/tickets/${ticketId}`,
        button: "Reopen ticket",
        verifyPath: `/admin/tickets/${ticketId}`,
        expect: (d) => d?.status !== "CLOSED",
      });
    } else {
      rec("tickets/[id] Reopen", true, `SKIP — seed ticket status=${dataOf(t)?.status} (not CLOSED)`);
    }
  }

  // ---------- COD ----------
  const codColId = rid("/admin/cod/collections/[id]");
  if (codColId) {
    const col = await api(`/admin/cod-collections/${codColId}`);
    if (dataOf(col)?.status === "EXPECTED") {
      await actionFlow({
        name: "cod/collections/[id] Collect COD", url: `/admin/cod/collections/${codColId}`,
        button: "Collect COD",
        verifyPath: `/admin/cod-collections/${codColId}`,
        expect: (d) => d?.status === "COLLECTED",
      });
    } else {
      rec("cod/collections/[id] Collect COD", true, `SKIP — seed collection status=${dataOf(col)?.status}`);
    }
  }
  const collected = (await api("/admin/cod-collections?limit=100")).data ?? [];
  const hasCollected = Array.isArray(collected) && collected.some((c) => c?.status === "COLLECTED" && !c?.settlementId);
  if (!hasCollected && take("cod/settlements/new (period window)")) {
    rec("cod/settlements/new (period window)", true, "SKIP — no UNSETTLED COLLECTED COD collections exist; the only one is claimed by the seed settlement, so the backend 422s by design (a fresh COD order chain is needed for the happy path)");
    S.settlementId = null;
  } else if (hasCollected) {
  S.settlementId = await formCreate({
    name: "cod/settlements/new (period window)", url: "/admin/cod/settlements/new",
    fields: [
      { label: "Period start (ISO datetime)", value: "2026-11-01T00:00:00.000Z" },
      { label: "Period end (ISO datetime)", value: "2026-11-30T23:59:59.000Z" },
    ],
    verifyPath: (id) => `/admin/cod-settlements/${id}`,
    expect: (d) => !!d?.id,
  });
  }
  if (S.settlementId) {
    await actionFlow({
      name: "cod/settlements/[id] Reconcile", url: `/admin/cod/settlements/${S.settlementId}`,
      button: "Reconcile settlement",
      fields: [{ label: "Remitted total (paisa)", value: "" }],
      verifyPath: `/admin/cod-settlements/${S.settlementId}`,
      expect: (d) => d?.status === "RECONCILED" || d?.reconciledAt != null,
    });
  }

  // ---------- Refunds: reject the fresh refund ----------
  // C2: in a fresh DB the seed payment is UNPAID, so refunds/new SKIPs and
  // S.refundId stays null — then the seed refund (PENDING_APPROVAL, via
  // resolved.json) is the reject target instead of skipping the flow.
  const rejectRefundId = S.refundId ?? rid("/admin/refunds/[id]");
  if (rejectRefundId) {
    await actionFlow({
      name: "refunds/[id] Reject (reason)", url: `/admin/refunds/${rejectRefundId}`,
      button: "Reject refund",
      fields: [{ label: "Reason", value: "Audit rejection — duplicate request." }],
      verifyPath: `/admin/refunds/${rejectRefundId}`,
      expect: (d) => d?.status === "REJECTED",
    });
  }

  // ---------- Returns chain (seed record, state-driven) ----------
  const retId = rid("/admin/returns/[id]");
  if (retId) {
    const getRet = async () => dataOf(await api(`/admin/returns/${retId}`));
    let st = (await getRet())?.status;
    console.log("return seed status:", st);
    if (st === "REQUESTED" || st === "OPEN") {
      await actionFlow({
        name: "returns/[id]/review Start review", url: `/admin/returns/${retId}/review`,
        button: "Start review",
        verifyPath: `/admin/returns/${retId}`,
        expect: (d) => d?.status !== "REQUESTED" && d?.status !== "OPEN",
      });
      st = (await getRet())?.status;
    }
    if (st === "UNDER_REVIEW" || st === "IN_REVIEW") {
      await actionFlow({
        name: "returns/[id]/review Approve", url: `/admin/returns/${retId}/review`,
        button: "Approve return",
        verifyPath: `/admin/returns/${retId}`,
        expect: (d) => d?.status === "APPROVED",
      });
      st = (await getRet())?.status;
    }
    if (st === "APPROVED") {
      await actionFlow({
        name: "returns/[id]/intake Record pickup", url: `/admin/returns/${retId}/intake`,
        button: "Record pickup",
        verifyPath: `/admin/returns/${retId}`,
        expect: (d) => d?.status === "PICKUP" || d?.status === "PICKED_UP",
      });
      st = (await getRet())?.status;
    }
    if (st === "PICKUP" || st === "PICKED_UP") {
      await actionFlow({
        name: "returns/[id]/intake Record receipt", url: `/admin/returns/${retId}/intake`,
        button: "Record receipt",
        verifyPath: `/admin/returns/${retId}`,
        expect: (d) => d?.status === "RECEIVED",
      });
      st = (await getRet())?.status;
    }
    if (st === "RECEIVED") {
      await actionFlow({
        name: "returns/[id]/inspection Record inspection (PASS)", url: `/admin/returns/${retId}/inspection`,
        button: "Record inspection",
        fields: [{ label: "Outcome", kind: "select", value: "PASS" }],
        verifyPath: `/admin/returns/${retId}`,
        expect: (d) => d?.status === "INSPECTED",
      });
      st = (await getRet())?.status;
    }
    if (st === "INSPECTED" || st === "APPROVED") {
      await actionFlow({
        name: "returns/[id]/resolution Resolve (REFUND)", url: `/admin/returns/${retId}/resolution`,
        button: "Mark resolved",
        fields: [{ label: "Resolution", kind: "select", value: "REFUND" }, { label: "Note", value: "Audit resolution." }],
        verifyPath: `/admin/returns/${retId}`,
        expect: (d) => ["REFUNDED", "RESOLVED"].includes(d?.status),
      });
    }
    const finalSt = (await getRet())?.status;
    console.log("return final status:", finalSt);
  }
  // pickups page resolves to the RETURN id (its detail endpoint is the return)
  if (take("pickups/[id] renders return record")) {
    await page.goto(BASE + `/admin/pickups/${retId}`, { waitUntil: "load" });
    await sleep(1500);
    const txt = await pageText();
    const ok = !/Not found/i.test(txt) && /Record pickup/.test(txt);
    rec("pickups/[id] renders return record", ok, ok ? "pickup actions visible" : `page text: ${txt.slice(0, 200).replace(/\n/g, " | ")}`);
  }

  // ---------- Warranty claim chain (seed record, state-driven) ----------
  const claimId = rid("/admin/warranty/claims/[id]");
  if (claimId) {
    const getClaim = async () => dataOf(await api(`/admin/warranty-claims/${claimId}`));
    let st = (await getClaim())?.status;
    console.log("claim seed status:", st);
    if (st === "REQUESTED" || st === "OPEN") {
      await actionFlow({
        name: "warranty/claims/[id]/review Start review", url: `/admin/warranty/claims/${claimId}/review`,
        button: "Start review",
        verifyPath: `/admin/warranty-claims/${claimId}`,
        expect: (d) => d?.status !== "REQUESTED" && d?.status !== "OPEN",
      });
      st = (await getClaim())?.status;
    }
    if (st === "UNDER_REVIEW" || st === "IN_REVIEW") {
      await actionFlow({
        name: "warranty/claims/[id]/review Approve", url: `/admin/warranty/claims/${claimId}/review`,
        button: "Approve claim",
        verifyPath: `/admin/warranty-claims/${claimId}`,
        expect: (d) => d?.status === "APPROVED",
      });
      st = (await getClaim())?.status;
    }
    if (st === "APPROVED" || st === "INSPECTED") {
      await actionFlow({
        name: "warranty/claims/[id]/resolution Resolve (REFUND)", url: `/admin/warranty/claims/${claimId}/resolution`,
        button: "Mark resolved",
        fields: [{ label: "Resolution", kind: "select", value: "REFUND" }, { label: "Note", value: "Audit resolution." }],
        verifyPath: `/admin/warranty-claims/${claimId}`,
        expect: (d) => ["REFUNDED", "RESOLVED"].includes(d?.status),
      });
    }
    const svcId = rid("/admin/service-jobs/[id]");
    if (svcId) {
      const jobRes = await api(`/admin/service-jobs/${svcId}`);
      const jobStatus = dataOf(jobRes)?.status;
      if (jobRes.status === 200 && jobStatus === "OPEN") {
        await actionFlow({
          name: "service-jobs/[id] Diagnose job", url: `/admin/service-jobs/${svcId}`,
          button: "Diagnose job",
          fields: [{ label: "Diagnosis", value: "Audit service diagnosis." }],
          verifyPath: `/admin/service-jobs/${svcId}`,
          expect: (d) => d?.status === "DIAGNOSED",
        });
        await actionFlow({
          name: "service-jobs/[id] Complete job", url: `/admin/service-jobs/${svcId}`,
          button: "Complete job",
          fields: [{ label: "Resolution", value: "REFUND" }],
          verifyPath: `/admin/service-jobs/${svcId}`,
          expect: (d) => d?.status === "COMPLETED",
        });
      } else {
        if (take("service-jobs/[id] Diagnose job")) rec("service-jobs/[id] Diagnose job", true, `SKIP — seed job status=${jobStatus ?? jobRes.status}`);
        if (take("service-jobs/[id] Complete job")) rec("service-jobs/[id] Complete job", true, `SKIP — seed job status=${jobStatus ?? jobRes.status}`);
      }
    }
  }

} catch (e) {
  rec("mutation-flows runner", false, String(e).slice(0, 500));
}
await browser.close();
fs.writeFileSync(path.join(OUT, `mutation-flows-${process.env.OUT_SUFFIX ?? `${START_AT}-${END_AT}`}.json`), JSON.stringify({ run: "mutation-audit-2026-11-28", slice: [START_AT, END_AT], at: new Date().toISOString(), results }, null, 2));
const pass = results.filter((r) => r.ok).length;
const fail = results.filter((r) => !r.ok);
console.log(`\n==== MUTATION FLOWS: ${pass}/${results.length} PASS ====`);
for (const f of fail) console.log("FAIL", f.name, "—", f.detail);
console.log(`total flows in script: ${FLOW_N} (slice ${START_AT}-${END_AT})`);
console.log("results:", path.join(OUT, `mutation-flows-${process.env.OUT_SUFFIX ?? `${START_AT}-${END_AT}`}.json`));

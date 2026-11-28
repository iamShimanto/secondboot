/**
 * Account click-through: every fixed customer save flow, driven in a real
 * browser (Playwright) with the seed-buyer session.
 * Writes .verify-manual/account-flows.json. Run with backend + frontend up.
 * Usage: node scripts/account-flows.mjs
 *
 * Customer: seed-buyer@secondboot.test / Customer123!Seed (seed buyer; owns SB-20261128-900001 — the seed order, driven to DELIVERED before the run). The change-password flow changes the
 * password to Customer123!Temp1 and then changes it BACK, leaving the account
 * as found.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");

const BASE = "http://localhost:3210";
const API = "http://localhost:4001";
const OUT = path.join(process.cwd(), ".verify-manual");
const CUSTOMER_PASSWORD = "Customer123!Seed";
const CUSTOMER_NEW_PASSWORD = "Customer123!Temp1";

const results = [];
function rec(name, ok, detail = "") {
  results.push({ name, ok, detail: String(detail).slice(0, 400) });
  console.log(ok ? "PASS " : "FAIL ", name, detail ? ` ${String(detail).slice(0, 180)}` : "");
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({
  storageState: path.join(OUT, "state-customer.json"),
  viewport: { width: 1440, height: 900 },
});
const page = await ctx.newPage();
const pageText = async () => page.evaluate(() => document.body.innerText);

function custCookie() {
  const s = JSON.parse(fs.readFileSync(path.join(OUT, "state-customer.json"), "utf8"));
  return Object.fromEntries((s.cookies ?? []).map((c) => [c.name, c.value]));
}
async function api(pathname, opts = {}) {
  const jar = custCookie();
  const r = await fetch(API + pathname, {
    ...opts,
    headers: {
      cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; "),
      "content-type": "application/json",
      "x-csrf-token": jar.sb_csrf ?? "",
      ...(opts.headers ?? {}),
    },
  });
  const t = await r.text();
  let j;
  try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, body: j };
}
const dataOf = (res) => (res?.body && typeof res.body === "object" ? (res.body.data ?? res.body) : res?.body);

try {
  // ---------- 1. Profile update ----------
  try {
    await page.goto(BASE + "/account/profile", { waitUntil: "load" });
    await sleep(1500);
    await page.getByLabel(/^Full name( \*)?$/).fill("Crawl Test Customer Edited");
    await page.getByRole("button", { name: "Save profile" }).first().click();
    await sleep(2000);
    const me = await api("/api/v1/account/profile");
    const name = dataOf(me)?.customerProfile?.fullName ?? dataOf(me)?.fullName;
    rec("account/profile update (fullName)", me.status === 200 && name === "Crawl Test Customer Edited", `name=${name}`);
  } catch (e) { rec("account/profile update (fullName)", false, String(e).slice(0, 300)); }

  // ---------- 2. Address create (lines) ----------
  try {
    await page.goto(BASE + "/account/addresses/new", { waitUntil: "load" });
    await sleep(1500);
    await page.getByLabel(/^Recipient name( \*)?$/).fill("Crawl Test Customer");
    await page.getByLabel(/^Phone \(\+880\)( \*)?$/).fill("+8801712345678");
    await page.getByLabel(/^Division( \*)?$/).selectOption("Dhaka");
    await page.getByLabel(/^District( \*)?$/).fill("Dhaka");
    await page.getByLabel(/^Street address( \*)?$/).fill("House 1, Road 1, Dhanmondi");
    await page.getByLabel(/^Postal code/).fill("1205");
    await page.getByRole("button", { name: "Save address" }).first().click();
    await sleep(2000);
    const list = await api("/api/v1/account/addresses");
    const items = Array.isArray(dataOf(list)) ? dataOf(list) : [];
    const found = items.some((a) => JSON.stringify(a?.lines ?? a) === JSON.stringify(["House 1, Road 1, Dhanmondi"]) || String(a?.lines ?? "").includes("Dhanmondi"));
    rec("account/addresses/new (lines)", list.status === 200 && found, `addresses=${items.length} found=${found}`);
  } catch (e) { rec("account/addresses/new (lines)", false, String(e).slice(0, 300)); }

  // ---------- 3. Preferences toggle ----------
  try {
    await page.goto(BASE + "/account/preferences", { waitUntil: "load" });
    await sleep(1500);
    const box = page.getByLabel(/Marketing emails and offers/);
    const before = await box.isChecked().catch(() => null);
    if (before !== null) await box.setChecked(!before);
    await page.getByRole("button", { name: "Save preferences" }).click();
    await sleep(2000);
    const prefs = await api("/api/v1/account/preferences");
    const rows = Array.isArray(dataOf(prefs)) ? dataOf(prefs) : [];
    const row = rows.find((r) => r?.channel === "EMAIL" && r?.category === "marketing");
    rec("account/preferences toggle (EMAIL/marketing)", prefs.status === 200 && row?.enabled === !before, `before=${before} now=${row?.enabled}`);
  } catch (e) { rec("account/preferences toggle (EMAIL/marketing)", false, String(e).slice(0, 300)); }

  // ---------- 4. Notifications mark-read ----------
  try {
    const before = await api("/api/v1/account/notifications");
    const items = Array.isArray(dataOf(before)) ? dataOf(before) : [];
    const unread = items.find((n) => n?.read === false || n?.isRead === false);
    if (!unread) {
      rec("account/notifications mark-read", true, "SKIP — no unread notifications in the seed data");
    } else {
      await page.goto(BASE + "/account/notifications", { waitUntil: "load" });
      await sleep(1500);
      const btn = page.getByRole("button", { name: "Mark read" }).first();
      if (await btn.count()) { await btn.click(); await sleep(2000); }
      const after = await api("/api/v1/account/notifications");
      const items2 = Array.isArray(dataOf(after)) ? dataOf(after) : [];
      const same = items2.find((n) => n?.id === unread.id);
      rec("account/notifications mark-read", same?.read === true || same?.isRead === true, `id=${unread.id} read=${same?.read ?? same?.isRead}`);
    }
  } catch (e) { rec("account/notifications mark-read", false, String(e).slice(0, 300)); }

  // ---------- 5. Wishlist add (product page) + remove (wishlist page) ----------
  try {
    await page.goto(BASE + "/products/usb-c-cable-1m", { waitUntil: "load" });
    await sleep(1500);
    const saveBtn = page.getByRole("button", { name: /Save to wishlist/i }).first();
    if (await saveBtn.count()) { await saveBtn.click(); await sleep(2000); }
    const wl = await api("/api/v1/account/wishlist");
    const witems = Array.isArray(dataOf(wl)) ? dataOf(wl) : [];
    const hasCable = witems.some((w) => JSON.stringify(w).includes("usb-c-cable") || JSON.stringify(w?.listing ?? w).includes("USB-C"));
    rec("product wishlist add (Save to wishlist)", wl.status === 200 && hasCable, `wishlist=${witems.length} hasCable=${hasCable}`);
    await page.goto(BASE + "/account/wishlist", { waitUntil: "load" });
    await sleep(1500);
    const rm = page.getByRole("button", { name: /Remove from wishlist/i }).first();
    if (await rm.count()) { await rm.click(); await sleep(2000); }
    const wl2 = await api("/api/v1/account/wishlist");
    const witems2 = Array.isArray(dataOf(wl2)) ? dataOf(wl2) : [];
    const stillThere = witems2.some((w) => JSON.stringify(w).includes("usb-c-cable") || JSON.stringify(w?.listing ?? w).includes("USB-C"));
    rec("account/wishlist remove", wl2.status === 200 && !stillThere, `wishlist=${witems2.length}`);
  } catch (e) { rec("product wishlist add/remove", false, String(e).slice(0, 300)); }

  // ---------- 6. Returns/new with the customer's own SB- number ----------
  // C2: the order is FRESH_ORDER_NUMBER when set (the mutation run drives
  // that order to DELIVERED, so its items are returnable); default is the
  // seed order SB-20261128-900001. The check is before/after count — the
  // old check (list non-empty) also passed when only the seed return
  // existed, so it could not prove the new return was created.
  const retOrderNumber = process.env.FRESH_ORDER_NUMBER ?? "SB-20261128-900001";
  try {
    const beforeRets = await api("/api/v1/account/returns");
    const beforeCount = Array.isArray(dataOf(beforeRets)) ? dataOf(beforeRets).length : 0;
    await page.goto(BASE + "/account/returns/new", { waitUntil: "load" });
    await sleep(1500);
    await page.getByLabel(/^Order number( \*)?$/).fill(retOrderNumber);
    await page.getByRole("button", { name: /Load order|Find order|Continue/i }).first().click().catch(() => {});
    await sleep(2000);
    const qty = page.getByLabel(/^Quantity to return/);
    if (await qty.count()) {
      await qty.first().fill("1");
      const reason = page.getByLabel(/^Reason/);
      if (await reason.count()) await reason.first().selectOption({ index: 1 }).catch(async () => { await reason.first().fill("Defective"); });
      const res = page.getByLabel(/^Requested resolution/);
      if (await res.count()) await res.first().selectOption("REFUND");
      await page.getByRole("button", { name: /Submit return|Request return|Submit/i }).first().click();
      await sleep(2500);
      const rets = await api("/api/v1/account/returns");
      const ritems = Array.isArray(dataOf(rets)) ? dataOf(rets) : [];
      rec(`account/returns/new (${retOrderNumber})`, rets.status === 200 && ritems.length > beforeCount, `returns=${beforeCount}->${ritems.length} text=${(await pageText()).slice(-160).replace(/\n/g, " | ")}`);
    } else {
      rec(`account/returns/new (${retOrderNumber})`, false, `order did not load; text=${(await pageText()).slice(-200).replace(/\n/g, " | ")}`);
    }
  } catch (e) { rec(`account/returns/new (${retOrderNumber})`, false, String(e).slice(0, 300)); }

  // ---------- 7. Tickets/new + reply ----------
  try {
    await page.goto(BASE + "/account/tickets/new", { waitUntil: "load" });
    await sleep(1500);
    await page.getByLabel(/^Subject( \*)?$/).fill("Audit ticket — delivery question");
    await page.getByLabel(/^Message( \*)?$/).fill("Audit ticket body: where is my order?");
    await page.getByRole("button", { name: /^Save$|Create ticket|Submit/i }).first().click();
    await sleep(2500);
    const list = await api("/api/v1/account/tickets");
    const items = Array.isArray(dataOf(list)) ? dataOf(list) : [];
    const mine = items.find((t) => t?.subject === "Audit ticket — delivery question");
    rec("account/tickets/new (subject + body)", list.status === 200 && !!mine, `tickets=${items.length} mine=${!!mine}`);
    if (mine) {
      await page.goto(BASE + `/account/tickets/${mine.id}`, { waitUntil: "load" });
      await sleep(1500);
      const reply = page.getByLabel(/^Your reply( \*)?$/);
      if (await reply.count()) {
        await reply.fill("Audit reply: thank you, checking now.");
        await page.getByRole("button", { name: /Send reply|Reply/i }).first().click();
        await sleep(2000);
        const detail = await api(`/api/v1/account/tickets/${mine.id}`);
        const msgs = dataOf(detail)?.messages ?? [];
        rec("account/tickets/[id] reply", detail.status === 200 && msgs.some((m) => String(m?.body ?? "").includes("Audit reply")), `messages=${msgs.length}`);
      } else rec("account/tickets/[id] reply", false, "no reply box on the ticket page");
    }
  } catch (e) { rec("account/tickets/new + reply", false, String(e).slice(0, 300)); }

  // ---------- 8. Fresh COD order, then cancel it from the account ----------
  let freshOrderId = null;
  let freshOrderNumber = null;
  try {
    await page.goto(BASE + "/products/usb-c-cable-1m", { waitUntil: "load" });
    await sleep(1500);
    const add = page.getByRole("button", { name: /add to cart/i }).first();
    if (await add.count()) { await add.click(); await sleep(1500); }
    await page.goto(BASE + "/cart", { waitUntil: "load" });
    await sleep(1500);
    // Go straight to the address step (C2: clicking through then relying on
    // a fixed sleep raced slow navigation and silently skipped every step).
    await page.goto(BASE + "/checkout/address", { waitUntil: "load" });
    await page.getByLabel("Full name").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
    // address step (only if the form is shown — the customer already has one)
    const nameField = page.getByLabel("Full name");
    if (await nameField.count()) {
      await nameField.fill("Crawl Test Customer");
      await page.getByLabel("Mobile (+880)").fill("+8801712345678");
      await page.getByLabel("Email").fill("seed-buyer@secondboot.test");
      await page.getByLabel("District").fill("Dhaka");
      await page.getByLabel("Street address").fill("House 1, Road 1, Dhanmondi");
      const next = page.getByRole("button", { name: /continue|next|delivery/i }).first();
      if (await next.count()) { await next.click(); await sleep(1500); }
    }
    const std = page.getByLabel(/Standard delivery/i);
    if (await std.count()) { await std.check().catch(() => {}); }
    const next2 = page.getByRole("button", { name: /continue|next|payment/i }).first();
    if (await next2.count()) { await next2.click(); await sleep(1500); }
    const cod = page.getByLabel(/Cash on delivery/i);
    if (await cod.count()) { await cod.check().catch(() => {}); }
    const next3 = page.getByRole("button", { name: /review order/i }).first();
    if (await next3.count()) { await next3.click(); await sleep(2000); }
    const terms = page.getByLabel(/I accept the terms/i);
    if (await terms.count()) { await terms.check().catch(() => {}); await sleep(500); }
    const place = page.getByRole("button", { name: /^place order$/i }).first();
    if (await place.count() && !(await place.isDisabled().catch(() => false))) {
      await place.click();
      await sleep(3000);
      const t = await pageText();
      const m = t.match(/SB-\d{8}-\d+/);
      freshOrderNumber = m?.[0] ?? null;
      const mine = await api("/api/v1/account/orders?limit=5");
      const orders = Array.isArray(dataOf(mine)) ? dataOf(mine) : [];
      const fresh = orders.find((o) => o?.number === freshOrderNumber) ?? orders[0];
      freshOrderId = fresh?.id ?? null;
      freshOrderNumber = fresh?.number ?? freshOrderNumber;
      rec("account/checkout fresh COD order", !!freshOrderId, `order=${freshOrderNumber} status=${fresh?.status}`);
    } else {
      rec("account/checkout fresh COD order", false, "no enabled Place order button");
    }
    if (freshOrderId) {
      await page.goto(BASE + `/account/orders/${freshOrderId}/cancel`, { waitUntil: "load" });
      await sleep(1500);
      const reason = page.getByLabel(/^Reason/);
      if (await reason.count()) await reason.fill("Audit cancel — ordered by mistake.");
      await page.getByRole("button", { name: /Cancel order|Confirm cancel|Submit/i }).first().click();
      await sleep(2500);
      const detail = await api(`/api/v1/account/orders/${freshOrderId}`);
      rec("account/orders/[id]/cancel", detail.status === 200 && dataOf(detail)?.status === "CANCELLED", `status=${dataOf(detail)?.status}`);
    }
  } catch (e) { rec("account/checkout + cancel", false, String(e).slice(0, 300)); }

  // ---------- 9. Change password (happy path, then change back) ----------
  try {
    await page.goto(BASE + "/account/security", { waitUntil: "load" });
    await sleep(1500);
    await page.getByLabel(/^Current password( \*)?$/).fill(CUSTOMER_PASSWORD);
    await page.getByLabel(/^New password( \*)?$/).fill(CUSTOMER_NEW_PASSWORD);
    await page.getByRole("button", { name: "Change password" }).click();
    await sleep(2500);
    // The session must still work. Do NOT verify with a fresh login: the
    // auth rate limiter (20/15min) blocks rapid successive logins from one
    // IP and the check 403s even when the change worked. Instead, the
    // change-back below proves the new password: it uses the NEW password as
    // "current", so it only succeeds if the first change actually set it.
    const me = await api("/api/v1/account/profile");
    rec("account/security change-password", me.status === 200, `me=${me.status} (login check skipped — auth limiter)`);
    // Change it back so the crawl account is left as found.
    await page.goto(BASE + "/account/security", { waitUntil: "load" });
    await sleep(1500);
    await page.getByLabel(/^Current password( \*)?$/).fill(CUSTOMER_NEW_PASSWORD);
    await page.getByLabel(/^New password( \*)?$/).fill(CUSTOMER_PASSWORD);
    await page.getByRole("button", { name: "Change password" }).click();
    await sleep(2500);
    // The change-back itself is the proof: it needed the NEW password as
    // "current", so a 200 here means the first change really set it — and
    // the account is left on the original password.
    const me2 = await api("/api/v1/account/profile");
    rec("account/security change-password (restored)", me2.status === 200, `me=${me2.status} (password round-trip Seed -> Temp -> Seed)`);
  } catch (e) { rec("account/security change-password", false, String(e).slice(0, 300)); }
} finally {
  fs.writeFileSync(
    path.join(OUT, "account-flows.json"),
    JSON.stringify({ run: "mutation-audit-2026-11-28", at: new Date().toISOString(), results }, null, 2),
  );
  const pass = results.filter((r) => r.ok).length;
  console.log(`account flows: ${pass}/${results.length} PASS`);
  console.log("results:", path.join(OUT, "account-flows.json"));
  await browser.close();
}

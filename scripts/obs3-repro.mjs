/**
 * OBS-3 reproduction (LIVE): 5 genuine guest checkouts against the fresh
 * OBS-3 listing, with EVERY /checkout/quote request/response captured,
 * field-entry timeline recorded, and proper waits (waitForURL, not sleeps)
 * so a script-timing artefact cannot masquerade as an app stall.
 *
 * Entry styles:
 *  A1 fast fill, B2 order (name, phone, email, district, address)
 *  A2 slow human-like typing (70ms/char), B2 order
 *  A3 slow typing, varied order: district FIRST, then name, phone, email, address last
 *  A4 fast fill, address FIRST, then district/name/phone/email; division
 *     flipped Chattogram -> Dhaka after the first quote fires
 *  A5 fast fill, then click through delivery as fast as the UI allows
 *     (race stress: Continue clicked ~immediately after page usable)
 *
 * Each placed order is admin-cancelled immediately afterwards so the single
 * serialized unit returns to AVAILABLE for the next attempt.
 * Writes: .verify-manual/obs3-repro-2026-11-29.json
 * Usage: node scripts/obs3-repro.mjs
 */
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const BASE = "https://secondboot.byteflyo.shop";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();

const setup = JSON.parse(fs.readFileSync(path.join(OUT, "obs3-setup-2026-11-29.json"), "utf8"));
const SLUG = setup.created.listingSlug;
const LISTING_ID = setup.created.listingId;
const UNIT_ID = setup.created.unitId;
console.log("listing:", LISTING_ID, SLUG, "unit:", UNIT_ID);

const report = { at: now(), slug: SLUG, listingId: LISTING_ID, unitId: UNIT_ID, attempts: [], apiProbes: {} };

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });

// ---- owner context (admin cancel + unit checks) ----
const ownCtx = await browser.newContext({ storageState: path.join(OUT, "state-owner-live.json"), viewport: { width: 1440, height: 900 } });
const op = await ownCtx.newPage();
await op.goto(`${BASE}/admin`, { waitUntil: "load" });
await sleep(1500);
const oapi = async (p, method = "GET", body) => op.evaluate(async ({ p, method, body }) => {
  let csrf = "";
  try { csrf = (document.cookie.match(/(?:^|; )sb_csrf=([^;]+)/) || [])[1] || ""; } catch {}
  const r = await fetch(`/api/v1${p}`, { method, headers: { "Content-Type": "application/json", ...(csrf ? { "x-csrf-token": csrf } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = { raw: t.slice(0, 300) }; }
  return { status: r.status, ...j };
}, { p, method, body });

async function unitStatus() {
  const u = await oapi(`/admin/units/${UNIT_ID}`);
  return u.data?.status ?? `?(${u.status})`;
}
console.log("unit status before attempts:", await unitStatus());

const ATTEMPTS = [
  { n: 1, style: "A1 fast-fill B2-order", mode: "fast", order: ["name", "phone", "email", "district", "address"], divisionFlip: false, fastThrough: false },
  { n: 2, style: "A2 slow-type B2-order", mode: "slow", order: ["name", "phone", "email", "district", "address"], divisionFlip: false, fastThrough: false },
  { n: 3, style: "A3 slow-type district-first", mode: "slow", order: ["district", "name", "phone", "email", "address"], divisionFlip: false, fastThrough: false },
  { n: 4, style: "A4 fast-fill address-first + division flip", mode: "fast", order: ["address", "district", "name", "phone", "email"], divisionFlip: true, fastThrough: false },
  { n: 5, style: "A5 fast-fill + fast-through delivery", mode: "fast", order: ["name", "phone", "email", "district", "address"], divisionFlip: false, fastThrough: true },
];

const VALUES = {
  name: "OBS3 Guest Buyer",
  phone: "+8801712345679",
  district: "Dhaka",
  address: "House 1, Road 1, Dhanmondi",
};
const LABELS = {
  name: "Full name", phone: "Mobile (+880)", email: "Email",
  district: "District", address: "Street address",
};

for (const att of ATTEMPTS) {
  const email = `obs3-guest${att.n}@secondboot.test`;
  const rec = { attempt: att.n, style: att.style, email, timeline: [], quotes: [], cartItemRequests: [], consoleErrors: [], pageErrors: [], failedRequests: [], outcome: null, orderNumber: null, orderId: null };
  console.log(`\n===== ATTEMPT ${att.n} (${att.style}) email=${email} =====`);
  const t0 = Date.now();
  const mark = (ev, detail = "") => { rec.timeline.push({ t: +((Date.now() - t0) / 1000).toFixed(2), ev, detail: String(detail).slice(0, 300) }); console.log(`  [${rec.timeline.at(-1).t}s] ${ev} ${String(detail).slice(0, 160)}`); };
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => rec.pageErrors.push(String(e).slice(0, 200)));
    page.on("console", (m) => { if (m.type() === "error") rec.consoleErrors.push(m.text().slice(0, 200)); });
    page.on("requestfailed", (r) => rec.failedRequests.push(`${r.url()} :: ${r.failure()?.errorText ?? ""}`.slice(0, 200)));
    page.on("request", (req) => {
      if (req.url().includes("/checkout/quote") && req.method() === "POST") {
        let body = req.postData() ?? "";
        rec.quotes.push({ t: +((Date.now() - t0) / 1000).toFixed(2), dir: "request", body });
        mark("quote-request", body.slice(0, 220));
      }
      if (req.url().includes("/cart/items") && req.method() === "POST") {
        rec.cartItemRequests.push({ t: +((Date.now() - t0) / 1000).toFixed(2), dir: "request", body: req.postData() ?? "" });
        mark("cart-items-post", (req.postData() ?? "").slice(0, 200));
      }
    });
    page.on("response", async (res) => {
      if (res.url().includes("/cart/items") && res.request().method() === "POST") {
        let body = "";
        try { body = await res.text(); } catch { body = "<unreadable>"; }
        rec.cartItemRequests.push({ t: +((Date.now() - t0) / 1000).toFixed(2), dir: "response", status: res.status(), body: body.slice(0, 400) });
        mark("cart-items-response", `${res.status()} ${body.slice(0, 160)}`);
      }
      if (res.url().includes("/checkout/quote")) {
        let body = "";
        try { body = await res.text(); } catch { body = "<unreadable>"; }
        const q = rec.quotes.find((x) => x.dir === "request" && !x.responded);
        const entry = { t: +((Date.now() - t0) / 1000).toFixed(2), dir: "response", status: res.status(), body: body.slice(0, 600) };
        if (q) { Object.assign(q, { responded: true, status: res.status(), responseBody: body.slice(0, 600) }); }
        else rec.quotes.push(entry);
        // snapshot checkout state at quote-response time
        let snap = "";
        try { snap = await page.evaluate(() => (sessionStorage.getItem("secondboot-checkout") ?? "")).catch(() => ""); } catch { snap = ""; }
        if (q) q.stateAtResponse = snap.slice(0, 400);
        mark("quote-response", `${res.status()} ${body.slice(0, 160)}`);
      }
      if (res.url().includes("/checkout/orders") && res.request().method() === "POST") {
        let body = "";
        try { body = await res.text(); } catch { body = "<unreadable>"; }
        rec.placeOrderResponse = { status: res.status(), body: body.slice(0, 600) };
        mark("place-order-response", `${res.status()} ${body.slice(0, 200)}`);
      }
    });

    // Product page -> add to cart. MUST wait for hydration: the button is
    // visible in SSR HTML before React attaches, and a pre-hydration click
    // is a silent no-op (proven by obs3-addtocart-probe: visible-click at
    // ~3s left the cart empty in all 5 first attempts; networkidle+4s -> 201).
    await page.goto(`${BASE}/products/${SLUG}`, { waitUntil: "load", timeout: 60000 });
    await page.getByRole("button", { name: /add to cart/i }).first().waitFor({ state: "visible", timeout: 30000 });
    await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => mark("note", "networkidle timeout on product page (continuing)"));
    await sleep(4000);
    mark("product-page-loaded", page.url());
    const getCart = async () => page.evaluate(() => fetch("/api/v1/cart").then((r) => r.json()).catch(() => ({})));
    const cartCount = async () => { const c = await getCart(); return c?.data?.items?.length ?? c?.items?.length ?? 0; };
    await page.getByRole("button", { name: /add to cart/i }).first().click();
    let cartItems = 0;
    for (let i = 0; i < 10 && cartItems < 1; i++) { await sleep(1000); cartItems = await cartCount(); }
    if (cartItems < 1) {
      mark("add-to-cart-retry", "cart still empty after first click — clicking once more post-hydration");
      await page.getByRole("button", { name: /add to cart/i }).first().click();
      for (let i = 0; i < 10 && cartItems < 1; i++) { await sleep(1000); cartItems = await cartCount(); }
    }
    const cart = await getCart();
    const cartId = cart?.data?.id ?? cart?.id ?? "";
    mark("add-to-cart", `cartId=${cartId} items=${cartItems}`);
    if (!cartId || cartItems < 1) throw new Error(`cart not populated after add-to-cart (2 clicks): ${JSON.stringify(cart).slice(0, 300)}`);
    rec.cartId = cartId;

    // Cart page (sanity) then address. Wait for hydration before filling:
    // a pre-hydration .fill() sets the DOM value but React never sees it,
    // so the typed values would be wiped on hydration and no quote would fire.
    await page.goto(`${BASE}/cart`, { waitUntil: "load", timeout: 60000 });
    await page.goto(`${BASE}/checkout/address`, { waitUntil: "load", timeout: 60000 });
    await page.getByLabel("Full name").first().waitFor({ state: "visible", timeout: 30000 });
    await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => mark("note", "networkidle timeout on address page (continuing)"));
    await sleep(3000);
    mark("address-page-ready", page.url());

    // Fill fields per attempt style.
    const fillOne = async (key) => {
      const label = LABELS[key];
      const value = key === "email" ? email : VALUES[key];
      const loc = page.getByLabel(label, { exact: false }).first();
      if (att.mode === "slow") {
        await loc.click();
        await page.keyboard.type(value, { delay: 70 });
        await sleep(400);
      } else {
        await loc.fill(value);
        await sleep(150);
      }
      mark(`filled-${key}`, value);
    };
    for (const key of att.order) await fillOne(key);

    // Division flip (A4): after first quote has had a chance to fire, change division.
    if (att.divisionFlip) {
      await sleep(2500); // let the Dhaka quote fire + return
      const div = page.getByLabel("Division").first();
      await div.selectOption("Chattogram");
      mark("division-flipped", "Dhaka -> Chattogram");
      await sleep(2500);
      await div.selectOption("Dhaka");
      mark("division-flipped", "Chattogram -> Dhaka");
      await sleep(1500);
    } else {
      await sleep(2000); // let quotes settle on the address page (none fire here — QuotePanel is on delivery+)
    }

    // Continue to delivery — exact button, waitForURL (not a fixed sleep).
    const tNav1 = Date.now();
    await page.getByRole("button", { name: "Continue to delivery", exact: true }).click();
    try {
      await page.waitForURL(/\/checkout\/delivery/, { timeout: 30000 });
      mark("nav-to-delivery", `took ${((Date.now() - tNav1) / 1000).toFixed(1)}s url=${page.url()}`);
    } catch {
      mark("NAV-FAIL-address-to-delivery", `still on ${page.url()} after 30s`);
      rec.outcome = "STALL address->delivery (Continue to delivery did not advance in 30s)";
      await page.screenshot({ path: path.join(OUT, "shots", `obs3-a${att.n}-stall-address.png`) }).catch(() => {});
      await ctx.close();
      report.attempts.push(rec);
      continue;
    }

    // Delivery page: wait for quote activity to settle, record panel state.
    // (Even the A5 fast-through waits for networkidle first: a
    // pre-hydration click on Continue is a no-op, not a race — the race
    // under test is clicking the instant the page is usable.)
    await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => mark("note", "networkidle timeout on delivery page (continuing)"));
    if (att.fastThrough) {
      await page.getByRole("button", { name: "Continue to payment", exact: true }).waitFor({ state: "visible", timeout: 30000 });
      mark("delivery-button-visible-fast", "clicking immediately");
    } else {
      await sleep(4000); // let QuotePanel fire + return
    }
    const quotePanelText = await page.locator("main").innerText().catch(() => "");
    const quoteOk = /Total:/.test(quotePanelText);
    const quoteWarn = /could not be created yet/.test(quotePanelText);
    mark("delivery-panel-state", `quoteTotalsShown=${quoteOk} quoteWarningShown=${quoteWarn} quotesSeen=${rec.quotes.filter((q) => q.dir === "request").length}`);
    rec.deliveryQuoteTotalsShown = quoteOk;
    rec.deliveryQuoteWarningShown = quoteWarn;
    await page.screenshot({ path: path.join(OUT, "shots", `obs3-a${att.n}-delivery.png`) }).catch(() => {});

    // Continue to payment — exact button, waitForURL.
    const tNav2 = Date.now();
    await page.getByRole("button", { name: "Continue to payment", exact: true }).click();
    try {
      await page.waitForURL(/\/checkout\/payment/, { timeout: 30000 });
      mark("nav-to-payment", `took ${((Date.now() - tNav2) / 1000).toFixed(1)}s url=${page.url()}`);
    } catch {
      mark("NAV-FAIL-delivery-to-payment", `still on ${page.url()} after 30s`);
      rec.outcome = "STALL delivery->payment (Continue to payment did not advance in 30s) — OBS-3 REPRODUCED";
      await page.screenshot({ path: path.join(OUT, "shots", `obs3-a${att.n}-stall-delivery.png`) }).catch(() => {});
      await ctx.close();
      report.attempts.push(rec);
      continue;
    }

    // Payment: COD -> review
    await page.getByLabel(/Cash on delivery/i).first().waitFor({ state: "visible", timeout: 30000 });
    await page.getByLabel(/Cash on delivery/i).first().check().catch(() => {});
    mark("payment-cod-selected", page.url());
    await page.getByRole("button", { name: "Review order", exact: true }).click();
    await page.waitForURL(/\/checkout\/review/, { timeout: 30000 });
    mark("nav-to-review", page.url());

    // Review: accept terms + place order
    const terms = page.getByLabel(/I accept the terms/i);
    if (await terms.count()) { await terms.check().catch(() => {}); }
    const place = page.getByRole("button", { name: /^place order$/i }).first();
    await place.waitFor({ state: "visible", timeout: 30000 });
    const disabled = await place.isDisabled().catch(() => null);
    mark("place-order-button", `disabled=${disabled}`);
    await place.click();
    await page.waitForURL(/\/checkout\/success/, { timeout: 60000 });
    const successText = await page.locator("main").innerText().catch(() => "");
    const mNum = successText.match(/SB-\d{8}-\d+/) ?? page.url().match(/SB-\d{8}-\d+/);
    rec.orderNumber = mNum?.[0] ?? null;
    mark("order-placed", `url=${page.url()} number=${rec.orderNumber}`);
    await page.screenshot({ path: path.join(OUT, "shots", `obs3-a${att.n}-success.png`) }).catch(() => {});
    await ctx.close();

    // Resolve order id + admin-cancel it, verify unit back to AVAILABLE.
    if (rec.orderNumber) {
      const orders = await oapi("/admin/orders?limit=10");
      const rows = orders.data ?? [];
      const mine = rows.find((o) => o.number === rec.orderNumber);
      rec.orderId = mine?.id ?? null;
      mark("order-in-admin", `id=${rec.orderId} status=${mine?.status}`);
      if (mine?.id) {
        const cancel = await oapi(`/admin/orders/${mine.id}/cancel`, "POST", { reason: `OBS-3 test order ${att.n} — cancel after reproduction attempt` });
        mark("order-cancelled", `status=${cancel.status} -> ${cancel.data?.status}`);
        rec.cancelStatus = cancel.data?.status ?? cancel.status;
        const after = await oapi(`/admin/orders/${mine.id}`);
        rec.orderStatusAfterCancel = after.data?.status;
      }
      const us = await unitStatus();
      rec.unitStatusAfterAttempt = us;
      mark("unit-status-after-attempt", us);
      if (us !== "AVAILABLE") throw new Error(`unit not AVAILABLE after attempt ${att.n} cancel (status=${us}) — cannot continue attempts`);
    }
    rec.outcome = rec.orderNumber ? `PLACED ${rec.orderNumber} then CANCELLED` : "reached success page but no order number found";
  } catch (e) {
    rec.outcome = `ERROR: ${String(e?.message ?? e).slice(0, 400)}`;
    mark("attempt-error", rec.outcome);
  }
  report.attempts.push(rec);
  console.log(`ATTEMPT ${att.n} OUTCOME: ${rec.outcome}`);
}

fs.writeFileSync(path.join(OUT, "obs3-repro-2026-11-29.json"), JSON.stringify(report, null, 2));
console.log("\nwrote .verify-manual/obs3-repro-2026-11-29.json");
await browser.close();

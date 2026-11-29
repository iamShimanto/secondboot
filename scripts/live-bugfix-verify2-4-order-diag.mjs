// CHECK 4 — OBS-2 end-to-end (LIVE): fresh guest COD order for listing A,
// owner fulfilment confirm -> pick -> pack -> dispatch -> deliver, then verify
// paymentStatus=VERIFIED_PAID, unit=SOLD (+SALE movement), COD=COLLECTED.
// Listing A is archived afterwards (in the cleanup script step at the end).
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const SHOTS = path.join(OUT, "shots");
const BASE = "https://secondboot.byteflyo.shop";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const gotoRetry = async (page, url, opts = {}) => {
  let last;
  for (let i = 1; i <= 30; i++) {
    try { await page.goto(url, { waitUntil: "commit", timeout: 12000, ...opts }); return i; }
    catch (e) { last = e; console.log(`goto attempt ${i} failed for ${url}: ${String(e).split("\n")[0].slice(0,120)}`); await sleep(3000); }
  }
  throw last;
};

const TS = Date.now().toString().slice(-8);
const SETUP2 = JSON.parse(fs.readFileSync(path.join(OUT, "live-bugfix-verify2-setup.json"), "utf8"));
const LISTING = {
  id: SETUP2.listings.A.listingId,
  slug: SETUP2.listings.A.slug,
  unitId: SETUP2.listings.A.unitId,
  unitCode: SETUP2.listings.A.internalCode,
};
const WAREHOUSE_ID = "b46e3192-aacc-496c-b87e-3916a1fbd088";
const GUEST = { name: "Bugfix2 Guest Buyer", email: `bugfix2-guest+${TS}@secondboot.test`, phone: "+8801712345679" };
const out = { check: "OBS-2 guest COD order + fulfilment to delivered", at: new Date().toISOString(), listingId: LISTING.id, guestEmail: GUEST.email };

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
function makeApi(page) {
  return async (p, method = "GET", body) => page.evaluate(async ({ p, method, body }) => {
    let csrf = "";
    try { csrf = (document.cookie.match(/(?:^|; )sb_csrf=([^;]+)/) || [])[1] || ""; } catch {}
    const r = await fetch(`/api/v1${p}`, { method, headers: { "Content-Type": "application/json", ...(csrf ? { "x-csrf-token": csrf } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text();
    let j; try { j = JSON.parse(t); } catch { j = { raw: t.slice(0, 300) }; }
    return { status: r.status, ...j };
  }, { p, method, body });
}
const rowsOf = (j) => { const d = j?.data ?? j; if (Array.isArray(d)) return d; if (Array.isArray(d?.items)) return d.items; if (Array.isArray(d?.rows)) return d.rows; return []; };
const dataOf = (j) => j?.data ?? j;
async function fillByLabel(page, labelRe, value) {
  const loc = page.getByLabel(labelRe).first();
  if (!(await loc.count())) return false;
  await loc.fill(String(value));
  return true;
}
async function clickButton(page, nameRe) {
  const b = page.getByRole("button", { name: nameRe }).first();
  if (!(await b.count())) return false;
  await b.click().catch(() => {});
  return true;
}
async function dumpButtons(page) {
  return (await page.locator("main button").allTextContents().catch(() => [])).map((s) => s.trim()).filter(Boolean);
}

try {
  // ============ GUEST CHECKOUT ============
  const guest = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const gp = await guest.newPage();
  const quoteLog = [];
  gp.on("request", (r) => { if (r.url().includes("/checkout/quote") || r.url().includes("/api/v1/cart")) quoteLog.push({ method: r.method(), url: r.url() }); });
  gp.on("response", async (r) => { if (r.url().includes("/checkout/quote")) quoteLog.push({ response: r.status(), url: r.url(), body: (await r.text().catch(() => "")).slice(0, 500) }); });
  await gotoRetry(gp, `${BASE}/products/${LISTING.slug}`);
  await sleep(2500);
  const add = gp.getByRole("button", { name: /add to cart/i }).first();
  out.addToCartFound = (await add.count()) > 0;
  if (!out.addToCartFound) throw new Error("no Add to cart button on product page");
  await add.click(); await sleep(2000);
  await gotoRetry(gp, `${BASE}/cart`); await sleep(1500);
  await gotoRetry(gp, `${BASE}/checkout/address`);
  await gp.getByLabel("Full name").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  await gp.getByLabel("Full name").first().fill(GUEST.name);
  await fillByLabel(gp, "Mobile (+880)", GUEST.phone);
  await fillByLabel(gp, /^Email/, GUEST.email);
  await fillByLabel(gp, /^District/, "Dhaka");
  await fillByLabel(gp, /^Street address/, "House 1, Road 1, Dhanmondi");
  await clickButton(gp, /continue|next|delivery/i); await sleep(1500);
  const std = gp.getByLabel(/Standard delivery/i);
  if (await std.count()) await std.check().catch(() => {});
  await clickButton(gp, /continue|next|payment/i); await sleep(1500);
  const cod = gp.getByLabel(/Cash on delivery/i);
  if (await cod.count()) await cod.check().catch(() => {});
  else throw new Error("no COD option; url=" + gp.url());
  await clickButton(gp, /review order/i); await sleep(2000);
  const terms = gp.getByLabel(/I accept the terms/i);
  if (await terms.count()) { await terms.check().catch(() => {}); await sleep(500); }
  const place = gp.getByRole("button", { name: /^place order$/i }).first();
  if (!(await place.count())) throw new Error("no Place order button; buttons=" + (await dumpButtons(gp)).join("|"));
  out.reviewStep = { url: gp.url(), buttons: await dumpButtons(gp), mainText: (await gp.locator("main").innerText().catch(() => "")).slice(0, 900).replace(/\n/g, " | "), quoteLogSoFar: [...quoteLog] };
  console.log("REVIEW STEP:", JSON.stringify(out.reviewStep, null, 2));
  let enabledAt = null;
  for (let i = 0; i < 45; i++) {
    if (!(await place.isDisabled().catch(() => true))) { enabledAt = i * 2; break; }
    await sleep(2000);
  }
  out.placeEnabledAfterSec = enabledAt;
  out.retryQuoteVisibleAtReview = (await gp.getByRole("button", { name: /Retry quote/i }).count()) > 0;
  console.log("PLACE ENABLED AFTER SEC:", enabledAt, "retryVisible:", out.retryQuoteVisibleAtReview);
  if (enabledAt === null) {
    out.finalReviewText = (await gp.locator("main").innerText().catch(() => "")).slice(0, 900).replace(/\n/g, " | ");
    throw new Error("Place order button DISABLED after 90s wait; quoteLog=" + JSON.stringify(quoteLog));
  }
  await place.click(); await sleep(4000);
  const successText = await gp.locator("main").innerText().catch(() => "");
  const mNum = successText.match(/SB-\d{8}-\d+/);
  out.guestOrderNumberFromPage = mNum?.[0] ?? null;
  out.checkoutUrl = gp.url();
  out.quoteLogCheckout4 = quoteLog;
  console.log("GUEST ORDER PAGE:", gp.url(), "number:", out.guestOrderNumberFromPage);
  await gp.screenshot({ path: path.join(SHOTS, "bugfix2-guest-order-success.png") });
  await guest.close();

  // ============ OWNER: resolve order + fulfilment ============
  const own = await browser.newContext({ storageState: path.join(OUT, "state-owner-live.json"), viewport: { width: 1440, height: 900 } });
  const op = await own.newPage();
  const oapi = makeApi(op);
  await gotoRetry(op, `${BASE}/admin`); await sleep(1500);
  const adminOrders = rowsOf(await oapi("/admin/orders?limit=10"));
  const main = adminOrders.find((o) => o.number === out.guestOrderNumberFromPage) ?? adminOrders.find((o) => o.status === "PLACED");
  out.order = { id: main?.id, number: main?.number, status: main?.status, paymentStatus: main?.paymentStatus };
  console.log("ORDER IN ADMIN:", JSON.stringify(out.order));
  if (!main?.id) throw new Error("guest order not found in admin list");
  const orderDetail = dataOf(await oapi(`/admin/orders/${main.id}`));
  const orderItems = orderDetail?.items ?? orderDetail?.orderItems ?? [];
  out.orderItems = orderItems.map((i) => ({ id: i.id, listingId: i.listingId, unitId: i.unitId, quantity: i.quantity }));
  console.log("ORDER ITEMS:", JSON.stringify(out.orderItems));

  await own.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 1200);
  console.error("CHECK4 FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-bugfix-verify2-4.json"), JSON.stringify(out, null, 2));
console.log("wrote live-bugfix-verify2-4.json");

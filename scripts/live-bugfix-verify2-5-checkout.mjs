// CHECK 5 — OBS-3 guest checkout (LIVE) on listing B.
// 1) Fresh guest checkout with network capture: ZERO quote requests with
//    cartId "—" and ZERO 422s on /api/v1/checkout/quote.
// 2) Abort the createQuote request once on the delivery step -> "Retry quote"
//    button must appear; click it -> fresh quote 201 + order summary renders.
// Order is NOT placed.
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
const SLUG = SETUP2.listings.B.slug;
const GUEST = { name: "Bugfix2 Guest Buyer", email: `bugfix2-guest+${TS}@secondboot.test`, phone: "+8801712345679" };
const out = { check: "OBS-3 guest checkout quote behaviour", at: new Date().toISOString(), listingSlug: SLUG, guestEmail: GUEST.email };

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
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

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const quoteLog = [];   // every quote request/response observed
  const cartLog = [];    // GET /cart timing
  let cartResolvedAt = null;
  page.on("request", (r) => {
    const u = r.url();
    if (u.includes("/api/v1/checkout/quote")) {
      quoteLog.push({ phase: "request", method: r.method(), url: u, postData: (r.postData() || "").slice(0, 300), at: Date.now() });
    }
    if (u.includes("/api/v1/cart")) cartLog.push({ phase: "request", method: r.method(), url: u, at: Date.now() });
  });
  page.on("response", async (r) => {
    const u = r.url();
    if (u.includes("/api/v1/checkout/quote")) {
      quoteLog.push({ phase: "response", url: u, status: r.status(), body: (await r.text().catch(() => "")).slice(0, 300), at: Date.now() });
    }
    if (u.includes("/api/v1/cart") && cartResolvedAt === null) cartResolvedAt = Date.now();
  });

  // --- Phase 1: normal guest checkout to the delivery step (no interception) ---
  await gotoRetry(page, `${BASE}/products/${SLUG}`);
  await sleep(2500);
  const add = page.getByRole("button", { name: /add to cart/i }).first();
  out.addToCartFound = (await add.count()) > 0;
  await add.click(); await sleep(2000);
  await gotoRetry(page, `${BASE}/cart`); await sleep(1500);
  await gotoRetry(page, `${BASE}/checkout/address`);
  await page.getByLabel("Full name").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  await page.getByLabel("Full name").first().fill(GUEST.name);
  await fillByLabel(page, "Mobile (+880)", GUEST.phone);
  await fillByLabel(page, /^Email/, GUEST.email);
  await fillByLabel(page, /^District/, "Dhaka");
  await fillByLabel(page, /^Street address/, "House 1, Road 1, Dhanmondi");
  out.phase1QuoteLog = [...quoteLog];
  out.phase1CartLog = [...cartLog];
  console.log("PHASE1 quote log:", JSON.stringify(out.phase1QuoteLog, null, 2));
  console.log("PHASE1 cart log:", JSON.stringify(out.phase1CartLog, null, 2));

  // --- Phase 2: arm abort-once for the delivery step's createQuote ---
  let abortedOnce = false;
  await page.route("**/api/v1/checkout/quote", async (route) => {
    const req = route.request();
    if (req.method() === "POST" && !abortedOnce) {
      abortedOnce = true;
      quoteLog.push({ phase: "ABORTED-BY-TEST", method: "POST", url: req.url(), postData: (req.postData() || "").slice(0, 300), at: Date.now() });
      await route.abort("failed");
      return;
    }
    await route.continue();
  });
  out.abortArmed = true;
  await clickButton(page, /continue|next|delivery/i);
  await sleep(4000);
  out.afterDeliveryStep = {
    url: page.url(),
    abortedOnce,
    quoteLog: [...quoteLog],
  };
  console.log("AFTER DELIVERY STEP:", JSON.stringify(out.afterDeliveryStep, null, 2));
  const mainText1 = await page.locator("main").innerText().catch(() => "");
  out.deliveryStepText = mainText1.slice(0, 800).replace(/\n/g, " | ");
  const retryBtn = page.getByRole("button", { name: /Retry quote/i }).first();
  out.retryButtonVisible = (await retryBtn.count()) > 0;
  console.log("RETRY BUTTON VISIBLE:", out.retryButtonVisible);
  console.log("DELIVERY STEP TEXT:", out.deliveryStepText);
  await page.screenshot({ path: path.join(SHOTS, "bugfix2-quote-retry.png") });

  // --- Phase 3: click Retry quote, expect fresh quote 201 + summary ---
  if (out.retryButtonVisible) {
    const before = quoteLog.length;
    await retryBtn.click();
    await sleep(4000);
    out.afterRetry = {
      url: page.url(),
      newQuoteEntries: quoteLog.slice(before),
      retryButtonStillVisible: (await page.getByRole("button", { name: /Retry quote/i }).count()) > 0,
    };
    const mainText2 = await page.locator("main").innerText().catch(() => "");
    out.afterRetry.summaryText = mainText2.slice(0, 900).replace(/\n/g, " | ");
    out.afterRetry.summaryRenders = /order summary|summary|total/i.test(mainText2) && /32,?000|৳/.test(mainText2);
    console.log("AFTER RETRY:", JSON.stringify(out.afterRetry, null, 2));
    await page.screenshot({ path: path.join(SHOTS, "bugfix2-quote-retry-after.png") });
  }
  // Any quote with cartId "—" or any 422, across the whole run?
  const dashQuotes = quoteLog.filter((e) => (e.postData || e.url || "").includes("—") || (e.postData || "").includes("%E2%80%94"));
  const quote422s = quoteLog.filter((e) => e.phase === "response" && e.status === 422);
  const quote201s = quoteLog.filter((e) => e.phase === "response" && e.status === 201);
  out.totals = {
    totalQuoteRequests: quoteLog.filter((e) => e.phase === "request").length,
    abortedByTest: quoteLog.filter((e) => e.phase === "ABORTED-BY-TEST").length,
    dashCartIdQuotes: dashQuotes.length,
    quote422s: quote422s.length,
    quote201s: quote201s.length,
    quoteResponses: quoteLog.filter((e) => e.phase === "response").map((e) => e.status),
  };
  console.log("TOTALS:", JSON.stringify(out.totals, null, 2));
  console.log("FULL QUOTE LOG:", JSON.stringify(quoteLog, null, 2));
  out.fullQuoteLog = quoteLog;
  out.cartLog = cartLog;
  await ctx.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 1200);
  console.error("CHECK5 FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-bugfix-verify2-5.json"), JSON.stringify(out, null, 2));
console.log("wrote live-bugfix-verify2-5.json");

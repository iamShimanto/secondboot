/**
 * OBS-3 verification on the LOCAL dev stack (frontend :3000 -> backend :4000).
 * Fresh guest checkout: product -> cart -> address -> delivery.
 * Captures EVERY POST /api/v1/checkout/quote request body + status and asserts:
 *  (1) ZERO quote requests carry cartId "—" (the OBS-3 422 root cause);
 *  (2) at least one quote request carries a real-UUID cartId and returns 201;
 *  (3) the QuotePanel renders server totals on the delivery step.
 * No order is placed. Run: node scripts/obs3-verify-local.mjs
 */
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");

const BASE = "http://localhost:3000";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const results = [];
const rec = (name, ok, detail = "") => { results.push({ name, ok, detail: String(detail).slice(0, 500) }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${String(detail).slice(0, 300)}`); };

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("PAGEERR:", String(e).slice(0, 200)));

const quotes = [];
page.on("request", (r) => {
  if (r.url().includes("/api/v1/checkout/quote") && r.method() === "POST") {
    quotes.push({ url: r.url(), body: r.postData() ?? "", status: null });
  }
});
page.on("response", (r) => {
  if (r.url().includes("/api/v1/checkout/quote")) {
    const q = quotes.find((x) => x.status === null);
    if (q) q.status = r.status();
    console.log("QUOTE-RESP:", r.status(), r.url().slice(-60));
  }
});

// 1. Product page -> add to cart (guest).
await page.goto(`${BASE}/products/samsung-galaxy-a54-like-new-001`, { waitUntil: "networkidle", timeout: 90000 });
await page.waitForTimeout(1500);
console.log("PRODUCT:", page.url(), "|", (await page.evaluate(() => document.body.innerText)).slice(0, 120).replace(/\n/g, " / "));
await page.getByRole("button", { name: "Add to cart" }).first().click();
await page.waitForTimeout(1500);

// 2. Cart -> proceed to checkout -> address step.
await page.goto(`${BASE}/cart`, { waitUntil: "networkidle", timeout: 90000 });
await page.waitForTimeout(1200);
console.log("CART:", (await page.evaluate(() => document.body.innerText)).slice(0, 200).replace(/\n/g, " / "));
await page.getByRole("link", { name: "Proceed to checkout" }).first().click().catch(async () => {
  await page.getByRole("button", { name: "Proceed to checkout" }).first().click();
});
await page.waitForTimeout(1500);
console.log("AFTER-CART-CLICK URL:", page.url());

// 3. Address form (guest).
await page.getByLabel("Full name").fill("OBS3 Verify Guest");
await page.getByLabel("Mobile (+880)").fill("+8801712345678");
await page.getByLabel("Email").fill("obs3-verify-guest@secondboot.test");
await page.getByLabel("District").fill("Dhaka");
await page.getByLabel("Street address").fill("House 1, Road 1, Dhanmondi");
await page.getByRole("button", { name: "Continue to delivery" }).click();
await page.waitForTimeout(4000);
console.log("DELIVERY URL:", page.url());
console.log("DELIVERY BODY:", (await page.evaluate(() => document.body.innerText)).slice(0, 500).replace(/\n/g, " / "));

for (const q of quotes) console.log("QUOTE-REQ:", q.status, q.body.slice(0, 300));
const dashQuotes = quotes.filter((q) => (q.body || "").includes("—") || (q.body || "").includes("\\u2014"));
rec("OBS-3 ZERO quote requests with cartId '—'", dashQuotes.length === 0, `${quotes.length} quote request(s) total, ${dashQuotes.length} with em-dash`);
const uuidQuotes = quotes.filter((q) => { try { return UUID.test(JSON.parse(q.body).cartId); } catch { return false; } });
rec("OBS-3 quote fired with real-UUID cartId", uuidQuotes.length > 0, JSON.stringify(uuidQuotes.map((q) => ({ status: q.status, cartId: JSON.parse(q.body).cartId }))));
rec("OBS-3 quote returned 201", uuidQuotes.some((q) => q.status === 201), JSON.stringify(uuidQuotes.map((q) => q.status)));
const panelText = await page.evaluate(() => document.body.innerText);
rec("OBS-3 QuotePanel renders server totals on delivery step", /Order summary/.test(panelText) && /Total:/.test(panelText), panelText.slice(0, 200));

// 4. Division change refetch (OBS-3a): back to address, switch division, return.
const quotesBefore = quotes.length;
await page.goto(`${BASE}/checkout/address`, { waitUntil: "networkidle", timeout: 90000 });
await page.waitForTimeout(1200);
await page.getByLabel("Division").selectOption("Chattogram");
await page.getByRole("button", { name: "Continue to delivery" }).click();
await page.waitForTimeout(4000);
const ctkQuotes = quotes.filter((q) => (q.body || "").includes("Chattogram"));
rec("OBS-3a division change refetches quote with new division", ctkQuotes.length > 0, `${quotes.length - quotesBefore} new quote(s), ${ctkQuotes.length} with Chattogram`);
const dashAfter = quotes.filter((q) => (q.body || "").includes("—"));
rec("OBS-3 still ZERO em-dash cartId after division change", dashAfter.length === 0, `${quotes.length} total`);

await browser.close();
console.log(`\n${results.filter((r) => !r.ok).length} failures / ${results.length} checks`);

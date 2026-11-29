// CHECK 1c — toolbar search: header input has no name attr (type=search).
// Fill it, submit, capture URL + catalog/search request.
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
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

const out = { check: "BUG-1 toolbar search", at: new Date().toISOString() };

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const reqs = [];
  const resps = [];
  page.on("request", (r) => { if (r.url().includes("/api/v1/catalog/search")) reqs.push(r.url()); });
  page.on("response", async (r) => { if (r.url().includes("/api/v1/catalog/search")) resps.push({ url: r.url(), status: r.status() }); });
  await gotoRetry(page, `${BASE}/`);
  await sleep(2500);
  const tb = page.locator('header input[type="search"]').first();
  console.log("toolbar input count:", await tb.count());
  await tb.fill("Galaxy");
  await tb.press("Enter");
  await sleep(3500);
  const mainText = await page.locator("main").innerText().catch(() => "");
  out.afterType = {
    url: page.url(),
    qParams: new URL(page.url()).searchParams.getAll("q"),
    requests: reqs,
    responses: resps,
    qCountInRequest: reqs[0] ? new URL(reqs[0]).searchParams.getAll("q").length : null,
    showsCatalogueError: mainText.includes("The catalogue could not be loaded"),
    rendersBugfixListing: mainText.includes("Bugfix2 Test"),
  };
  console.log("AFTER TYPE:", JSON.stringify(out.afterType, null, 2));
  await ctx.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 1000);
  console.error("CHECK1c FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-bugfix-verify2-1c.json"), JSON.stringify(out, null, 2));
console.log("wrote live-bugfix-verify2-1c.json");

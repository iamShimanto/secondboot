// CHECK 1b — BUG-1 re-probe now that published A54 listings exist.
// Also dumps header search inputs + all /new-arrivals API requests.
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

const out = { check: "BUG-1 search re-probe (published listings exist)", at: new Date().toISOString() };

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const searchReqs = [];
  const searchResps = [];
  page.on("request", (r) => { if (r.url().includes("/api/v1/catalog/search")) searchReqs.push(r.url()); });
  page.on("response", async (r) => { if (r.url().includes("/api/v1/catalog/search")) searchResps.push({ url: r.url(), status: r.status() }); });

  await gotoRetry(page, `${BASE}/search?q=A54`);
  await sleep(3500);
  const mainText = await page.locator("main").innerText().catch(() => "");
  out.searchPage = {
    url: page.url(),
    requests: searchReqs,
    responses: searchResps,
    qCount: searchReqs[0] ? new URL(searchReqs[0]).searchParams.getAll("q").length : null,
    rendersBugfixListing: mainText.includes("Bugfix2 Test"),
    rendersAnyResultCard: /Bugfix2 Test|Galaxy A54/.test(mainText),
    showsCatalogueError: mainText.includes("The catalogue could not be loaded"),
    resultCountText: (mainText.match(/\d+ result[s]?/i) || ["none"])[0],
  };
  console.log("SEARCH:", JSON.stringify(out.searchPage, null, 2));

  // Toolbar: dump every input in the header, then type + submit.
  const headerInputs = await page.locator("header input").evaluateAll((els) => els.map((e) => ({ name: e.getAttribute("name"), type: e.getAttribute("type"), placeholder: e.getAttribute("placeholder"), value: e.value })));
  out.toolbarInputs = headerInputs;
  console.log("HEADER INPUTS:", JSON.stringify(headerInputs));
  const tb = page.locator('header input[name="q"]').first();
  if (await tb.count()) {
    searchReqs.length = 0; searchResps.length = 0;
    await tb.fill("Galaxy");
    await tb.press("Enter");
    await sleep(3500);
    out.toolbarAfterType = { url: page.url(), qParams: new URL(page.url()).searchParams.getAll("q"), requests: [...searchReqs], responses: [...searchResps] };
  } else {
    const anyQ = page.locator('input[name="q"]').first();
    if (await anyQ.count()) {
      searchReqs.length = 0; searchResps.length = 0;
      await anyQ.fill("Galaxy");
      await anyQ.press("Enter");
      await sleep(3500);
      out.toolbarAfterType = { url: page.url(), qParams: new URL(page.url()).searchParams.getAll("q"), requests: [...searchReqs], responses: [...searchResps] };
    } else out.toolbarAfterType = null;
  }
  console.log("TOOLBAR AFTER TYPE:", JSON.stringify(out.toolbarAfterType, null, 2));

  // /new-arrivals: capture ALL api requests.
  const allApi = [];
  page.on("request", (r) => { if (r.url().includes("/api/v1/")) allApi.push(r.url()); });
  await gotoRetry(page, `${BASE}/new-arrivals`);
  await sleep(3500);
  out.newArrivals = { url: page.url(), apiRequests: allApi };
  console.log("NEW-ARRIVALS:", JSON.stringify(out.newArrivals, null, 2));
  await ctx.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 1000);
  console.error("CHECK1b FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-bugfix-verify2-1b.json"), JSON.stringify(out, null, 2));
console.log("wrote live-bugfix-verify2-1b.json");

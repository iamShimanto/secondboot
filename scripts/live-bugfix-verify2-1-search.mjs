// CHECK 1 — BUG-1 search (LIVE). Anon browser: /search?q=A54 network capture,
// toolbar search retype, /new-arrivals condition-once.
// Writes evidence into the shared JSON via stdout (parent script merges).
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const SHOTS = path.join(OUT, "shots");
fs.mkdirSync(SHOTS, { recursive: true });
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

const out = { check: "BUG-1 search", at: new Date().toISOString() };

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const searchReqs = [];
  page.on("request", (r) => {
    const u = r.url();
    if (u.includes("/api/v1/catalog/search")) searchReqs.push({ method: r.method(), url: u });
  });
  const searchResps = [];
  page.on("response", async (r) => {
    const u = r.url();
    if (u.includes("/api/v1/catalog/search")) searchResps.push({ url: u, status: r.status() });
  });

  await gotoRetry(page, `${BASE}/search?q=A54`);
  await sleep(3000);
  const text = await page.locator("main").innerText().catch(() => "");
  out.searchPage = {
    url: page.url(),
    requests: searchReqs,
    responses: searchResps,
    qCountInFirstRequest: searchReqs[0] ? (new URL(searchReqs[0].url).searchParams.getAll("q").length) : null,
    firstRequestStatus: searchResps[0]?.status ?? null,
    rendersA54: text.includes("Galaxy A54") || text.includes("A54"),
    showsCatalogueError: text.includes("The catalogue could not be loaded"),
    snippet: text.slice(0, 250).replace(/\n/g, " | "),
  };
  console.log("SEARCH PAGE:", JSON.stringify(out.searchPage, null, 2));

  // Toolbar search: type a new term and submit.
  const searchBox = page.getByRole("searchbox").first().or(page.locator('input[type="search"]').first()).or(page.locator('input[name="q"]').first());
  const boxCount = await page.locator('header input[name="q"], header input[type="search"], header input[placeholder*="earch" i]').count();
  out.toolbar = { headerSearchInputs: boxCount };
  const tb = page.locator('header input[name="q"]').first();
  if (await tb.count()) {
    searchReqs.length = 0; searchResps.length = 0;
    await tb.fill("Galaxy");
    await tb.press("Enter");
    await sleep(3000);
    out.toolbar.afterType = {
      url: page.url(),
      qParams: new URL(page.url()).searchParams.getAll("q"),
      requests: searchReqs,
      responses: searchResps,
    };
  } else {
    // Fallback: any visible search input on the page.
    const any = page.locator('input[name="q"]').first();
    if (await any.count()) {
      searchReqs.length = 0; searchResps.length = 0;
      await any.fill("Galaxy");
      await any.press("Enter");
      await sleep(3000);
      out.toolbar.afterType = { url: page.url(), qParams: new URL(page.url()).searchParams.getAll("q"), requests: searchReqs, responses: searchResps };
    } else out.toolbar.afterType = null;
  }
  console.log("TOOLBAR:", JSON.stringify(out.toolbar, null, 2));

  // /new-arrivals: condition param must appear once.
  const naReqs = [];
  page.on("request", (r) => { if (r.url().includes("/api/v1/catalog/search")) naReqs.push(r.url()); });
  await gotoRetry(page, `${BASE}/new-arrivals`);
  await sleep(3000);
  const naSearchReqs = naReqs.filter((u) => u.includes("condition"));
  out.newArrivals = {
    url: page.url(),
    searchRequestsWithCondition: naSearchReqs,
    conditionCountInFirst: naSearchReqs[0] ? new URL(naSearchReqs[0]).searchParams.getAll("condition").length : null,
  };
  console.log("NEW-ARRIVALS:", JSON.stringify(out.newArrivals, null, 2));
  await page.screenshot({ path: path.join(SHOTS, "bugfix2-search-1440.png") });
  await ctx.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 1000);
  console.error("CHECK1 FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-bugfix-verify2-1.json"), JSON.stringify(out, null, 2));
console.log("wrote live-bugfix-verify2-1.json");

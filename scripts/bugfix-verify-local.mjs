/**
 * Verify BUG-1 + BUG-3 fixes against the FIXED local frontend (port 3000)
 * proxied to the LIVE backend (API_URL=https://secondboot.byteflyo.shop).
 * No proxy needed for localhost. Customer state for /account/orders.
 */
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const BASE = "http://127.0.0.1:3000";
const results = [];
const rec = (name, ok, detail = "") => { results.push({ name, ok, detail: String(detail).slice(0, 400) }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${String(detail).slice(0, 300)}`); };

const browser = await chromium.launch({ args: ["--no-sandbox"] });

// ---- BUG-3: /account/orders at 390px (fixed build, live data) ----
{
  const ctx = await browser.newContext({ storageState: path.join(ROOT, ".verify-manual/live-state-customer.json"), viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/account/orders`, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(1500);
  const m = await page.evaluate(() => {
    const vw = window.innerWidth;
    const bad = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.right > vw + 0.5 || r.left < -0.5) {
        if (getComputedStyle(el).position === "fixed") continue;
        bad.push(`${el.tagName.toLowerCase()} right=${Math.round(r.right)} text=${(el.textContent || "").trim().slice(0, 30)}`);
      }
    }
    const btn = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Search");
    const br = btn?.getBoundingClientRect();
    return { innerWidth: vw, scrollWidth: document.documentElement.scrollWidth, overflow: document.documentElement.scrollWidth - vw, tableRows: document.querySelectorAll("table tbody tr").length, searchBtnRight: br ? Math.round(br.right) : null, offenders: bad.slice(0, 10) };
  });
  rec("BUG-3 /account/orders 390px scrollWidth==390", m.scrollWidth === 390, JSON.stringify(m));
  await ctx.close();
}

// ---- BUG-1: search + condition dedupe ----
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const seen = [];
  page.on("request", (r) => { if (r.url().includes("/api/v1/catalog/")) seen.push(r.url()); });
  await page.goto(`${BASE}/search?q=A54`, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(2000);
  const searchReqs = seen.filter((u) => u.includes("/catalog/search"));
  const countQ = (u) => (u.match(/[?&]q=/g) || []).length;
  rec("BUG-1 /search?q=A54 request carries exactly one q", searchReqs.length > 0 && searchReqs.every((u) => countQ(u) === 1), JSON.stringify(searchReqs));
  const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 600));
  const hasError = /could not be loaded|Something went wrong/i.test(bodyText);
  rec("BUG-1 search page renders without catalogue error", !hasError, bodyText.slice(0, 200));
  // Toolbar shows current q and drives q on submit
  const toolbarVal = await page.evaluate(() => document.querySelector('input[placeholder="Search…"]')?.value ?? null);
  rec("BUG-1 toolbar shows current q value", toolbarVal === "A54", `toolbar value=${JSON.stringify(toolbarVal)}`);
  await page.fill('input[placeholder="Search…"]', "Galaxy");
  await page.click('button:has-text("Search")');
  await page.waitForTimeout(2000);
  const urlAfter = page.url();
  const galaxyReqs = seen.filter((u) => u.includes("/catalog/search") && u.includes("Galaxy"));
  rec("BUG-1 toolbar search updates q (single q=Galaxy)", urlAfter.includes("q=Galaxy") && galaxyReqs.length > 0 && galaxyReqs.every((u) => countQ(u) === 1), `${urlAfter} :: ${JSON.stringify(galaxyReqs.slice(-1))}`);
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const seen = [];
  page.on("request", (r) => { if (r.url().includes("/api/v1/catalog/products")) seen.push(r.url()); });
  await page.goto(`${BASE}/new-arrivals`, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(1500);
  const countCond = (u) => (u.match(/[?&]condition=/g) || []).length;
  const first = seen.filter((u) => u.includes("/catalog/products"));
  rec("BUG-1 /new-arrivals exactly one condition (baked new)", first.length > 0 && first.every((u) => countCond(u) === 1 && u.includes("condition=new")), JSON.stringify(first.slice(0, 2)));
  await page.goto(`${BASE}/new-arrivals?condition=refurbished`, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(1500);
  const second = seen.filter((u) => u.includes("/catalog/products") && u.includes("refurbished"));
  const refReqs = seen.filter((u) => u.includes("/catalog/products"));
  rec("BUG-1 /new-arrivals?condition=refurbished: explicit wins, exactly one", refReqs.length > 0 && refReqs.every((u) => countCond(u) === 1) && second.length > 0, JSON.stringify(refReqs.slice(-2)));
  await ctx.close();
}

await browser.close();
console.log("\n" + results.filter((r) => !r.ok).length + " failures");

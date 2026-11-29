/**
 * Re-verify BUG-1, BUG-2, BUG-3 on the LOCAL dev stack (frontend :3000 ->
 * backend :4000, seeded DB). BUG-2 is read-only: it checks the Status select
 * renders PUBLISHED selected; NO save is attempted (backend schema still
 * DRAFT|READY until the parallel backend worker lands the extension).
 * Owner password is read from backend/.env (BOOTSTRAP_OWNER_PASSWORD or the
 * seed default) inside this script and never printed.
 * Run: node scripts/bugfix-verify-local2.mjs
 */
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
import fs from "node:fs";

const BASE = "http://localhost:3000";
const results = [];
const rec = (name, ok, detail = "") => { results.push({ name, ok, detail: String(detail).slice(0, 500) }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${String(detail).slice(0, 300)}`); };
const envFile = fs.readFileSync("/home/hatch/workspace/secondboot/backend/.env", "utf8");
const ownerPw = (envFile.match(/^BOOTSTRAP_OWNER_PASSWORD=(.*)$/m) || [])[1]?.trim() || "Owner123!ChangeMe";

const browser = await chromium.launch({ args: ["--no-sandbox"] });

// ---- BUG-3: /account/orders at 390px, logged in as seed buyer ----
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(1000);
  await page.getByLabel(/email/i).first().fill("seed-buyer@secondboot.test");
  await page.getByLabel(/password/i).first().fill("Customer123!Seed");
  await page.getByRole("button", { name: /sign in|log in/i }).first().click();
  await page.waitForTimeout(2500);
  await page.goto(`${BASE}/account/orders`, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(2000);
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
  await page.waitForTimeout(2500);
  const searchReqs = seen.filter((u) => u.includes("/catalog/search"));
  const countQ = (u) => (u.match(/[?&]q=/g) || []).length;
  rec("BUG-1 /search?q=A54 request carries exactly one q", searchReqs.length > 0 && searchReqs.every((u) => countQ(u) === 1), JSON.stringify(searchReqs));
  const bodyText = await page.evaluate(() => document.body.innerText);
  rec("BUG-1 search page renders results, no catalogue error", /Samsung Galaxy A54/.test(bodyText) && !/could not be loaded|Something went wrong/i.test(bodyText), bodyText.slice(0, 150).replace(/\n/g, " / "));
  const toolbarVal = await page.evaluate(() => document.querySelector('input[placeholder="Search…"]')?.value ?? null);
  rec("BUG-1 toolbar shows current q value", toolbarVal === "A54", `toolbar value=${JSON.stringify(toolbarVal)}`);
  await page.locator('form:has(input[placeholder="Search…"]) input[placeholder="Search…"]').fill("Galaxy");
  await page.locator('form:has(input[placeholder="Search…"]) button[type="submit"]').click();
  await page.waitForTimeout(2500);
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
  await page.waitForTimeout(2000);
  const countCond = (u) => (u.match(/[?&]condition=/g) || []).length;
  const first = seen.filter((u) => u.includes("/catalog/products"));
  rec("BUG-1 /new-arrivals exactly one condition (baked new)", first.length > 0 && first.every((u) => countCond(u) === 1 && u.includes("condition=new")), JSON.stringify(first.slice(0, 2)));
  await page.goto(`${BASE}/new-arrivals?condition=refurbished`, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(2000);
  const refReqs = seen.filter((u) => u.includes("/catalog/products"));
  rec("BUG-1 /new-arrivals?condition=refurbished: explicit wins, exactly one", refReqs.length > 0 && refReqs.every((u) => countCond(u) === 1 && u.includes("condition=refurbished")), JSON.stringify(refReqs.slice(-2)));
  await ctx.close();
}

// ---- BUG-2: listing edit form, PUBLISHED seed listing (read-only) ----
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(1000);
  await page.getByLabel(/email/i).first().fill("owner@secondboot.test");
  await page.getByLabel(/password/i).first().fill(ownerPw);
  await page.getByRole("button", { name: /sign in|log in/i }).first().click();
  await page.waitForTimeout(2500);
  await page.goto(`${BASE}/admin/listings/6ec4b53d-2184-4915-b76e-b97a9f33a5d2/edit`, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(2500);
  const sel = await page.evaluate(() => {
    const s = [...document.querySelectorAll("select")].find((x) => [...x.options].some((o) => o.value === "DRAFT"));
    if (!s) return null;
    return { value: s.value, options: [...s.options].map((o) => o.value) };
  });
  console.log("BUG-2 select:", JSON.stringify(sel));
  rec("BUG-2 Status select offers PUBLISHED + UNPUBLISHED, no ARCHIVED", !!sel && sel.options.includes("PUBLISHED") && sel.options.includes("UNPUBLISHED") && !sel.options.includes("ARCHIVED"), JSON.stringify(sel));
  rec("BUG-2 PUBLISHED listing renders as PUBLISHED (not DRAFT)", !!sel && sel.value === "PUBLISHED", JSON.stringify(sel));
  await ctx.close();
}

await browser.close();
console.log(`\n${results.filter((r) => !r.ok).length} failures / ${results.length} checks`);

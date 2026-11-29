// CHECK 2 — BUG-2 published-listing edit (LIVE) on listing A.
// Status select must show PUBLISHED + options DRAFT/READY/PUBLISHED/UNPUBLISHED.
// Price 3200000 -> 3201000 save (expect 200, stays PUBLISHED), then revert.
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

const SETUP2 = JSON.parse(fs.readFileSync(path.join(OUT, "live-bugfix-verify2-setup.json"), "utf8"));
const LISTING_ID = SETUP2.listings.A.listingId;
const PRICE_ORIG = 3200000;
const PRICE_NEW = 3201000;
const out = { check: "BUG-2 published-listing edit", at: new Date().toISOString(), listingId: LISTING_ID };

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
try {
  const ctx = await browser.newContext({ storageState: path.join(OUT, "state-owner-live.json"), viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const api = async (p, method = "GET", body) => page.evaluate(async ({ p, method, body }) => {
    let csrf = "";
    try { csrf = (document.cookie.match(/(?:^|; )sb_csrf=([^;]+)/) || [])[1] || ""; } catch {}
    const r = await fetch(`/api/v1${p}`, { method, headers: { "Content-Type": "application/json", ...(csrf ? { "x-csrf-token": csrf } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text();
    let j; try { j = JSON.parse(t); } catch { j = { raw: t.slice(0, 300) }; }
    return { status: r.status, ...j };
  }, { p, method, body });

  await gotoRetry(page, `${BASE}/admin`);
  await sleep(1500);
  const before = await api(`/admin/listings/${LISTING_ID}`);
  out.before = { status: before.status, listingStatus: before.data?.status, priceMinor: before.data?.priceMinor };
  console.log("BEFORE:", JSON.stringify(out.before));

  const patchLog = [];
  page.on("response", async (r) => {
    if (r.url().includes(`/admin/listings/${LISTING_ID}`) && r.request().method() === "PATCH") {
      patchLog.push({ status: r.status(), body: (await r.text().catch(() => "")).slice(0, 400) });
    }
  });

  await gotoRetry(page, `${BASE}/admin/listings/${LISTING_ID}/edit`);
  await sleep(2500);
  // Status select inspection.
  const statusSel = page.getByLabel(/Status/i).first();
  const statusInfo = { found: (await statusSel.count()) > 0 };
  if (statusInfo.found) {
    const tag = await statusSel.evaluate((el) => el.tagName);
    statusInfo.tag = tag;
    if (tag === "SELECT") {
      statusInfo.value = await statusSel.inputValue();
      statusInfo.options = await statusSel.evaluate((el) => [...el.options].map((o) => o.value));
    } else {
      statusInfo.text = (await statusSel.innerText().catch(() => "")).slice(0, 200);
      statusInfo.options = await page.locator("select").evaluateAll((els) => els.map((el) => ({ label: el.getAttribute("aria-label") || el.name, value: el.value, options: [...el.options].map((o) => o.value) })));
    }
  }
  out.statusSelect = statusInfo;
  console.log("STATUS SELECT:", JSON.stringify(statusInfo, null, 2));
  await page.screenshot({ path: path.join(SHOTS, "bugfix2-edit-before.png") });

  async function savePrice(targetPrice) {
    const priceLoc = page.getByLabel(/^Price \(paisa, integer\)/).first();
    const count = await priceLoc.count();
    if (!count) return { ok: false, detail: "no Price field on edit page" };
    await priceLoc.fill(String(targetPrice));
    patchLog.length = 0;
    const saveBtn = page.getByRole("button", { name: /^Save$/ }).first();
    await saveBtn.click();
    await sleep(3000);
    const after = await api(`/admin/listings/${LISTING_ID}`);
    const mainText = await page.locator("main").innerText().catch(() => "");
    return {
      priceFieldFound: true,
      patchResponses: [...patchLog],
      afterApi: { status: after.status, listingStatus: after.data?.status, priceMinor: after.data?.priceMinor },
      pageUrl: page.url(),
      pageShowsError: /422|error|failed/i.test(mainText.slice(0, 500)),
      pageSnippet: mainText.slice(0, 300).replace(/\n/g, " | "),
    };
  }

  out.save1 = await savePrice(PRICE_NEW);
  console.log("SAVE 1 (+1000):", JSON.stringify(out.save1, null, 2));
  out.save1Pass = out.save1.afterApi?.priceMinor === PRICE_NEW && out.save1.afterApi?.listingStatus === "PUBLISHED" && out.save1.patchResponses.some((r) => r.status === 200);

  // Revert to original price (second save, still PUBLISHED).
  await gotoRetry(page, `${BASE}/admin/listings/${LISTING_ID}/edit`);
  await sleep(2500);
  out.save2 = await savePrice(PRICE_ORIG);
  console.log("SAVE 2 (revert):", JSON.stringify(out.save2, null, 2));
  out.save2Pass = out.save2.afterApi?.priceMinor === PRICE_ORIG && out.save2.afterApi?.listingStatus === "PUBLISHED" && out.save2.patchResponses.some((r) => r.status === 200);
  await page.screenshot({ path: path.join(SHOTS, "bugfix2-edit-after.png") });
  await ctx.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 1000);
  console.error("CHECK2 FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-bugfix-verify2-2.json"), JSON.stringify(out, null, 2));
console.log("wrote live-bugfix-verify2-2.json");

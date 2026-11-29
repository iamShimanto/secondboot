// CHECK 3 — BUG-3 mobile overflow (LIVE) as test customer livetest+44859300.
// Fresh login, then /account/orders at 390px: scrollWidth must be exactly 390.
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

const EMAIL = "livetest+44859300@secondboot.test";
const PASSWORD = "LiveTest123!";
const out = { check: "BUG-3 mobile overflow /account/orders @390px", at: new Date().toISOString() };

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await gotoRetry(page, `${BASE}/login`);
  await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
  await sleep(2000);
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /^sign in$|^log ?in$/i }).first().click();
  await page.waitForURL(/account|mfa/, { timeout: 30000 }).catch(() => {});
  out.loginUrl = page.url();
  console.log("LOGIN LANDED:", page.url());
  const me = await page.evaluate(() => fetch("/api/v1/auth/me").then(async (r) => ({ status: r.status, body: (await r.text()).slice(0, 200) })).catch(() => ({ status: 0, body: "" })));
  out.authMe = me;
  console.log("AUTH/ME:", JSON.stringify(me));
  if (me.status === 200) await ctx.storageState({ path: path.join(OUT, "state-livetest-live2.json") });

  await gotoRetry(page, `${BASE}/account/orders`);
  await sleep(3000);
  const m = await page.evaluate(() => {
    const de = document.documentElement;
    const searchBtn = [...document.querySelectorAll("button")].find((b) => /search/i.test(b.textContent || ""));
    const r = searchBtn?.getBoundingClientRect();
    // Widest elements: find elements overflowing the viewport.
    const offenders = [];
    document.querySelectorAll("body *").forEach((el) => {
      const b = el.getBoundingClientRect();
      if (b.right > 391 || b.left < -1) {
        const cls = (el.className && typeof el.className === "string" ? el.className : "").slice(0, 80);
        offenders.push({ tag: el.tagName, cls, left: Math.round(b.left), right: Math.round(b.right), text: (el.textContent || "").trim().slice(0, 40) });
      }
    });
    return {
      scrollWidth: de.scrollWidth,
      clientWidth: de.clientWidth,
      innerWidth: window.innerWidth,
      overflowPx: de.scrollWidth - 390,
      searchButton: r ? { right: Math.round(r.right), left: Math.round(r.left), width: Math.round(r.width) } : null,
      orderRows: document.body.innerText.match(/SB-\d{8}-\d+/g) || [],
      topOffenders: offenders.slice(0, 12),
      offenderCount: offenders.length,
    };
  });
  out.orders390 = m;
  console.log("ORDERS @390:", JSON.stringify(m, null, 2));
  await page.screenshot({ path: path.join(SHOTS, "bugfix2-orders-390.png") });
  await ctx.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 1000);
  console.error("CHECK3 FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-bugfix-verify2-3.json"), JSON.stringify(out, null, 2));
console.log("wrote live-bugfix-verify2-3.json");

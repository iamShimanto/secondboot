/**
 * BUG-3 probe: /account/orders at 390px against LIVE.
 * Relay on 127.0.0.1:18081 (scripts/live-proxy-relay.mjs, RELAY_PORT=18081).
 * Logs in via saved customer state (.verify-manual/live-state-customer.json),
 * measures document scrollWidth and lists every element whose bounding rect
 * escapes the 390px viewport.
 * Usage: RELAY_PORT=18081 node scripts/live-proxy-relay.mjs  (separate shell)
 *        node scripts/bug3-orders-overflow-probe.mjs
 */
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const BASE = process.env.PROBE_BASE ?? "https://secondboot.byteflyo.shop";
const STATE = process.env.PROBE_STATE ?? path.join(ROOT, ".verify-manual/live-state-customer.json");

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
const ctx = await browser.newContext({ storageState: STATE, viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
page.on("request", (r) => {
  if (r.url().includes("/api/v1/catalog/search")) console.log("SEARCH-REQ:", r.url());
});
await page.goto(`${BASE}/account/orders`, { waitUntil: "networkidle", timeout: 60000 });
await page.waitForTimeout(1500);
const m = await page.evaluate(() => {
  const vw = window.innerWidth;
  const de = document.documentElement;
  const bad = [];
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.right > vw + 0.5 || r.left < -0.5) {
      const cs = getComputedStyle(el);
      if (cs.position === "fixed") continue;
      bad.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.className && typeof el.className === "string" ? el.className : "").slice(0, 80),
        text: (el.textContent || "").trim().slice(0, 40),
        left: Math.round(r.left * 10) / 10,
        right: Math.round(r.right * 10) / 10,
        width: Math.round(r.width * 10) / 10,
      });
    }
  }
  const rows = document.querySelectorAll("table tbody tr").length;
  const table = document.querySelector("table");
  const wrap = table?.closest("div");
  return {
    innerWidth: vw,
    scrollWidth: de.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    overflow: de.scrollWidth - vw,
    tableRows: rows,
    tableScrollWidth: table ? table.scrollWidth : null,
    tableClientWidth: table ? table.clientWidth : null,
    wrapScrollWidth: wrap ? wrap.scrollWidth : null,
    wrapClientWidth: wrap ? wrap.clientWidth : null,
    wrapOverflowX: wrap ? getComputedStyle(wrap).overflowX : null,
    offenders: bad.slice(0, 25),
    offenderCount: bad.length,
  };
});
console.log(JSON.stringify(m, null, 2));
await page.screenshot({ path: "/tmp/bug3-orders-live-390.png" }).catch(() => {});
await browser.close();

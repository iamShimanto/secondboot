/**
 * OBS-3 add-to-cart probe (LIVE): does POST /cart/items fire when "Add to
 * cart" is clicked, and with what result? Waits for hydration first.
 * Writes: .verify-manual/obs3-addtocart-probe-2026-11-29.json
 * Usage: node scripts/obs3-addtocart-probe.mjs
 */
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const BASE = "https://secondboot.byteflyo.shop";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const setup = JSON.parse(fs.readFileSync(path.join(OUT, "obs3-setup-2026-11-29.json"), "utf8"));
const SLUG = setup.created.listingSlug;
const out = { at: new Date().toISOString(), slug: SLUG, cartItemRequests: [], toasts: [] };

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on("request", (req) => {
    if (req.url().includes("/cart/items")) out.cartItemRequests.push({ t: new Date().toISOString(), method: req.method(), url: req.url(), body: req.postData() ?? null });
  });
  page.on("response", async (res) => {
    if (res.url().includes("/cart/items")) {
      let b = ""; try { b = await res.text(); } catch {}
      out.cartItemRequests.push({ t: new Date().toISOString(), response: true, status: res.status(), body: b.slice(0, 500) });
      console.log("cart/items response:", res.status(), b.slice(0, 300));
    }
  });
  page.on("console", (m) => { if (m.type() === "error") out.toasts.push(`console-error: ${m.text().slice(0, 200)}`); });
  await page.goto(`${BASE}/products/${SLUG}`, { waitUntil: "load", timeout: 60000 });
  console.log("loaded, waiting networkidle + 4s for hydration...");
  await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => console.log("networkidle timeout (continuing)"));
  await sleep(4000);
  const btn = page.getByRole("button", { name: /add to cart/i }).first();
  console.log("add-to-cart visible:", await btn.isVisible().catch(() => false), "enabled:", await btn.isEnabled().catch(() => false));
  await btn.click();
  console.log("clicked; waiting 5s...");
  await sleep(5000);
  const cart = await page.evaluate(() => fetch("/api/v1/cart").then((r) => r.json()).catch(() => ({})));
  out.cartAfterClick = cart;
  console.log("cart after click:", JSON.stringify(cart).slice(0, 400));
  const bodyText = await page.locator("body").innerText().catch(() => "");
  out.bodyHasAddedToast = /Added to cart/i.test(bodyText);
  out.bodyHasErrorToast = /Could not add to cart/i.test(bodyText);
  console.log("toast added?", out.bodyHasAddedToast, "error toast?", out.bodyHasErrorToast);
  await page.screenshot({ path: path.join(OUT, "shots", "obs3-addtocart-probe.png") }).catch(() => {});
  await ctx.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 800);
  console.error("PROBE FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "obs3-addtocart-probe-2026-11-29.json"), JSON.stringify(out, null, 2));
console.log("wrote .verify-manual/obs3-addtocart-probe-2026-11-29.json");

/**
 * OBS-3 setup part 2 (LIVE): walk the new unit through the legal QC path
 * RECEIVED -> INSPECTION -> QC_APPROVED -> AVAILABLE, then publish the
 * READY listing created in part 1 and verify the public product page.
 * Reads .verify-manual/obs3-setup-2026-11-29.json, updates it in place.
 * Usage: node scripts/obs3-setup2.mjs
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
const setupPath = path.join(OUT, "obs3-setup-2026-11-29.json");
const out = JSON.parse(fs.readFileSync(setupPath, "utf8"));
const unitId = out.created.unitId;
const listingId = out.created.listingId;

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
  await page.goto(`${BASE}/admin`, { waitUntil: "load" });
  await sleep(1500);

  out.created.unitStatusWalk = [];
  for (const to of ["INSPECTION", "QC_APPROVED", "AVAILABLE"]) {
    const r = await api(`/admin/units/${unitId}/status`, "POST", { toStatus: to, reason: `OBS-3 deploy-test QC path ${to}` });
    const cur = await api(`/admin/units/${unitId}`);
    out.created.unitStatusWalk.push({ to, postStatus: r.status, unitStatus: cur.data?.status, err: r.error ?? null });
    console.log(`unit -> ${to}: POST ${r.status}, now ${cur.data?.status}`);
    if (cur.data?.status !== to) throw new Error(`unit did not reach ${to}: ` + JSON.stringify(r).slice(0, 400));
  }
  out.created.unitStatusAfterCreate = "AVAILABLE";

  const pub = await api(`/admin/listings/${listingId}/publish`, "POST", {});
  console.log("publish:", pub.status, "->", pub.data?.status, "slug=", pub.data?.slug);
  out.created.listingStatusAfterPublish = pub.data?.status;
  out.created.listingSlug = pub.data?.slug ?? out.created.listingSlug;
  if (pub.data?.status !== "PUBLISHED") throw new Error("publish failed: " + JSON.stringify(pub).slice(0, 500));

  const pub2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pp = await pub2.newPage();
  await pp.goto(`${BASE}/products/${out.created.listingSlug}`, { waitUntil: "load" });
  await sleep(2500);
  const text = await pp.locator("main").innerText().catch(() => "");
  out.created.publicPage = { url: pp.url(), renders: text.includes("Galaxy A54") && /32,?000/.test(text), snippet: text.slice(0, 200).replace(/\n/g, " | ") };
  console.log("public page:", JSON.stringify(out.created.publicPage));
  if (!out.created.publicPage.renders) throw new Error("public page does not render the listing");
  await pub2.close();
  await ctx.close();
} catch (e) {
  out.setup2Error = String(e?.stack ?? e).slice(0, 1000);
  console.error("SETUP2 FAIL:", out.setup2Error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(setupPath, JSON.stringify(out, null, 2));
console.log("updated .verify-manual/obs3-setup-2026-11-29.json");

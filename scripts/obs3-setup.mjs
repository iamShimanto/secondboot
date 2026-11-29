/**
 * OBS-3 setup (LIVE): verify prior live-test state, create a FRESH unit
 * (the old deploy-test unit is DISPATCHED after the delivered order, so
 * add-to-cart would 409 on it) + a fresh deploy-test listing on the same
 * masters, DRAFT -> READY -> PUBLISHED.
 * Writes: .verify-manual/obs3-setup-2026-11-29.json
 * Usage: node scripts/obs3-setup.mjs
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

const M = {
  variantId: "e1b8a666-9243-4037-805b-8e50d20a0f0f",
  conditionId: "bae7ea43-4742-48ba-ad64-58722e65d15f",
  unitId: "5710cc79-55ec-43e8-a74b-7497c4716d3f", // old unit, expect DISPATCHED
  warehouseId: "b46e3192-aacc-496c-b87e-3916a1fbd088",
  oldListingId: "3e547806-696a-4b56-8977-a100dfea517e",
};
const out = { at: new Date().toISOString(), prior: {}, created: {} };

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

  const oldUnit = await api(`/admin/units/${M.unitId}`);
  out.prior.oldUnit = { status: oldUnit.status, unitStatus: oldUnit.data?.status, internalCode: oldUnit.data?.internalCode };
  console.log("old unit:", JSON.stringify(out.prior.oldUnit));
  const oldListing = await api(`/admin/listings/${M.oldListingId}`);
  out.prior.oldListing = { status: oldListing.status, listingStatus: oldListing.data?.status, title: oldListing.data?.title };
  console.log("old listing:", JSON.stringify(out.prior.oldListing));

  // Fresh unit for OBS-3 checkouts.
  const unitRes = await api("/admin/units", "POST", {
    variantId: M.variantId, internalCode: "UNIT-OBS3-A54-001",
    conditionId: M.conditionId, warehouseId: M.warehouseId, receivedCost: 3200000,
  });
  console.log("create unit:", unitRes.status, JSON.stringify(unitRes.data ?? unitRes).slice(0, 300));
  const newUnitId = unitRes.data?.id;
  out.created.unitId = newUnitId;
  out.created.unitInternalCode = "UNIT-OBS3-A54-001";
  out.created.unitCreateStatus = unitRes.status;
  if (!newUnitId) throw new Error("unit create failed: " + JSON.stringify(unitRes).slice(0, 500));
  let unitNow = await api(`/admin/units/${newUnitId}`);
  out.created.unitStatusAfterCreate = unitNow.data?.status;
  console.log("new unit status after create:", unitNow.data?.status);
  if (unitNow.data?.status !== "AVAILABLE") {
    const st = await api(`/admin/units/${newUnitId}/status`, "POST", { toStatus: "AVAILABLE", reason: "OBS-3 deploy-test unit — make available for guest checkout reproduction" });
    console.log("unit status -> AVAILABLE:", st.status, JSON.stringify(st.data ?? st).slice(0, 300));
    out.created.unitStatusFlip = { status: st.status, body: st.data ?? st.error ?? st };
    unitNow = await api(`/admin/units/${newUnitId}`);
    out.created.unitStatusAfterCreate = unitNow.data?.status;
  }

  // Fresh listing on the new unit.
  const listRes = await api("/admin/listings", "POST", {
    variantId: M.variantId, unitId: newUnitId, conditionId: M.conditionId,
    title: "OBS-3 Test — Samsung Galaxy A54",
    description: "OBS-3 reproduction listing — created 2026-11-29, to be archived after the test.",
    priceMinor: 3200000,
  });
  console.log("create listing:", listRes.status, JSON.stringify(listRes.data ?? listRes).slice(0, 300));
  const listingId = listRes.data?.id;
  out.created.listingId = listingId;
  out.created.listingSlug = listRes.data?.slug;
  out.created.listingStatusAfterCreate = listRes.data?.status;
  if (!listingId) throw new Error("listing create failed: " + JSON.stringify(listRes).slice(0, 500));
  const cur = await api(`/admin/listings/${listingId}`);
  const version = cur.data?.version;
  const ready = await api(`/admin/listings/${listingId}`, "PATCH", { version, status: "READY" });
  console.log("mark READY:", ready.status, "->", ready.data?.status);
  out.created.listingStatusAfterReady = ready.data?.status;
  const pub = await api(`/admin/listings/${listingId}/publish`, "POST", {});
  console.log("publish:", pub.status, "->", pub.data?.status, "slug=", pub.data?.slug);
  out.created.listingStatusAfterPublish = pub.data?.status;
  out.created.listingSlug = pub.data?.slug ?? out.created.listingSlug;

  // Public product page renders?
  const pub2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pp = await pub2.newPage();
  await pp.goto(`${BASE}/products/${out.created.listingSlug}`, { waitUntil: "load" });
  await sleep(2500);
  const text = await pp.locator("main").innerText().catch(() => "");
  out.created.publicPage = { url: pp.url(), renders: text.includes("Galaxy A54") && /32,?000/.test(text), snippet: text.slice(0, 200).replace(/\n/g, " | ") };
  console.log("public page:", JSON.stringify(out.created.publicPage));
  await pub2.close();
  await ctx.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 1000);
  console.error("SETUP FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "obs3-setup-2026-11-29.json"), JSON.stringify(out, null, 2));
console.log("wrote .verify-manual/obs3-setup-2026-11-29.json");

/**
 * OBS-3 cleanup (LIVE): archive the OBS-3 test listing, verify all 5 test
 * orders are CANCELLED, listing ARCHIVED, unit AVAILABLE. Appends the
 * verification into .verify-manual/obs3-repro-2026-11-29.json and writes
 * .verify-manual/obs3-cleanup-2026-11-29.json.
 * Usage: node scripts/obs3-cleanup.mjs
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
const repro = JSON.parse(fs.readFileSync(path.join(OUT, "obs3-repro-2026-11-29.json"), "utf8"));
const LISTING_ID = setup.created.listingId;
const UNIT_ID = setup.created.unitId;
const EXPECTED_ORDERS = repro.attempts.map((a) => a.orderNumber).filter(Boolean);
const out = { at: new Date().toISOString(), listingId: LISTING_ID, unitId: UNIT_ID, expectedOrders: EXPECTED_ORDERS };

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

  const arch = await api(`/admin/listings/${LISTING_ID}/archive`, "POST", {});
  out.archivePost = { status: arch.status, listingStatus: arch.data?.status };
  console.log("archive:", JSON.stringify(out.archivePost));
  const listing = await api(`/admin/listings/${LISTING_ID}`);
  out.listingAfter = { status: listing.status, listingStatus: listing.data?.status, title: listing.data?.title };
  console.log("listing now:", JSON.stringify(out.listingAfter));

  // Public product page must no longer render the listing as buyable.
  const pub = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pp = await pub.newPage();
  await pp.goto(`${BASE}/products/${setup.created.listingSlug}`, { waitUntil: "load" });
  await sleep(2500);
  const text = await pp.locator("main").innerText().catch(() => "");
  out.publicPageAfterArchive = { rendersListing: text.includes("OBS-3 Test") && /32,?000/.test(text), snippet: text.slice(0, 160).replace(/\n/g, " | ") };
  console.log("public page after archive:", JSON.stringify(out.publicPageAfterArchive));
  await pub.close();

  const orders = await api("/admin/orders?limit=25");
  const rows = orders.data ?? [];
  out.orders = EXPECTED_ORDERS.map((num) => {
    const o = rows.find((r) => r.number === num);
    return { number: num, found: !!o, id: o?.id ?? null, status: o?.status ?? null };
  });
  console.log("orders:", JSON.stringify(out.orders));
  const unit = await api(`/admin/units/${UNIT_ID}`);
  out.unitAfter = { status: unit.status, unitStatus: unit.data?.status, internalCode: unit.data?.internalCode };
  console.log("unit now:", JSON.stringify(out.unitAfter));
  // Prior live-test artefacts untouched?
  const oldListing = await api(`/admin/listings/${setup.prior ? "3e547806-696a-4b56-8977-a100dfea517e" : "3e547806-696a-4b56-8977-a100dfea517e"}`);
  out.priorListingStillArchived = oldListing.data?.status;
  const oldUnit = await api("/admin/units/5710cc79-55ec-43e8-a74b-7497c4716d3f");
  out.priorUnitStillDispatched = oldUnit.data?.status;
  console.log("prior listing:", out.priorListingStillArchived, "prior unit:", out.priorUnitStillDispatched);
  out.clean = out.listingAfter.listingStatus === "ARCHIVED"
    && out.orders.every((o) => o.status === "CANCELLED")
    && out.unitAfter.unitStatus === "AVAILABLE";
  console.log("CLEAN:", out.clean);
  await ctx.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 800);
  console.error("CLEANUP FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "obs3-cleanup-2026-11-29.json"), JSON.stringify(out, null, 2));
repro.cleanup = out;
repro.apiProbes = JSON.parse(fs.readFileSync(path.join(OUT, "obs3-apiprobes-2026-11-29.json"), "utf8"));
repro.verdict = "REPRODUCED — 422 quote with cartId '—' in 5/5 attempts (root cause below); delivery->payment navigation never stalled in any attempt";
repro.rootCause = {
  mechanism: "QuotePanel computes cartId via str(serverCart?.id ?? '') (checkout-flow.tsx). str() (components/templates.tsx:64-65) returns the display placeholder '—' for '', null or undefined. Before GET /cart resolves, cartId is therefore '—' (truthy), so the effect guard `if (!cartId ...) return;` does not block, and the effect fires createQuote({cartId:'—', address:{...valid...}, shippingOptionId:'standard'}) on delivery-page mount. Backend quoteSchema requires cartId uuid -> 422 VALIDATION fieldErrors.cartId ['Invalid UUID']. When GET /cart resolves, the cartId dep changes, the effect re-fires with the real uuid -> 201, quoteId saved, checkout proceeds. Self-healing in the happy path; the 422 + console error + brief 'quote could not be created yet' warning are visible on every guest checkout.",
  files: [
    "frontend/src/components/templates.tsx:64-66 (str() fallback '—')",
    "frontend/src/components/checkout-flow.tsx:126 (const cartId = str(serverCart?.id ?? ''))",
    "frontend/src/components/checkout-flow.tsx:129-131 (guard passes for '—'; effect deps [data.district, data.deliveryOption, data.addressLine, data.name, data.phone, cartId])",
    "backend/src/modules/checkout/schemas.ts:19-20 (quoteSchema cartId uuid)"
  ],
  fixHint: "Do NOT fix here per task. Suggested fix (for parent to assign): use the raw id (serverCart?.id ?? '') without str(), or guard on cartQ.isSuccess / a real uuid, so no quote fires until the cart is known. Optionally also add data.division to the effect deps (latent: division can only change on /checkout/address today, where no QuotePanel is mounted, so no stale-division quote was observed).",
  stallAssessment: "The OBS-3 stall itself (Continue-to-payment not advancing) did NOT reproduce in 5/5 attempts with proper waits (delivery->payment 0.6-0.7s each time, incl. A5 clicking 0.01s after the '—' quote fired). The B2 stall is most plausibly the B2 script artefact: 1.5s fixed sleeps + a loose /continue|next|payment/i button regex re-clicking 'Continue to delivery' while still on the address page on a slow proxy load (B3 header confirms the B2 guest run 'hit a delivery-step race' and a /tmp probe then placed SB-20261129-000003). The 422, however, is a real deterministic frontend bug, reproduced 5/5, and is the exact 422 OBS-3 reported (body was not captured then; captured now, 5x)."
};
fs.writeFileSync(path.join(OUT, "obs3-repro-2026-11-29.json"), JSON.stringify(repro, null, 2));
console.log("wrote .verify-manual/obs3-cleanup-2026-11-29.json + verdict into obs3-repro-2026-11-29.json");

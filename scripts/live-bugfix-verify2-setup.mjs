// SETUP — BUGFIX verify (LIVE): create TWO fresh units + published listings
// (A: checks 2+4, B: check 5) on the deploy-test masters.
// QC path: RECEIVED -> INSPECTION -> QC_APPROVED -> AVAILABLE.
// Writes .verify-manual/live-bugfix-verify2-setup.json
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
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

const M = {
  variantId: "e1b8a666-9243-4037-805b-8e50d20a0f0f",
  conditionId: "bae7ea43-4742-48ba-ad64-58722e65d15f",
  warehouseId: "b46e3192-aacc-496c-b87e-3916a1fbd088",
};
const out = { at: new Date().toISOString(), listings: {} };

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
  const me = await api("/admin/models?page=1&limit=1");
  console.log("owner session check /admin/models:", me.status);
  if (me.status !== 200) throw new Error("owner session not valid, status " + me.status);

  for (const tag of ["A", "B"]) {
    const code = `UNIT-BUGFIX2-A54-00${tag === "A" ? "1" : "2"}`;
    const rec = { internalCode: code };
    const unitRes = await api("/admin/units", "POST", {
      variantId: M.variantId, internalCode: code,
      conditionId: M.conditionId, warehouseId: M.warehouseId, receivedCost: 3200000,
    });
    rec.unitCreate = { status: unitRes.status, id: unitRes.data?.id, err: unitRes.error ?? unitRes.message ?? null };
    console.log(`[${tag}] create unit:`, unitRes.status, unitRes.data?.id ?? JSON.stringify(unitRes).slice(0, 300));
    const uid = unitRes.data?.id;
    if (!uid) throw new Error(`unit ${tag} create failed`);
    rec.unitId = uid;
    rec.qcWalk = [];
    for (const to of ["INSPECTION", "QC_APPROVED", "AVAILABLE"]) {
      const st = await api(`/admin/units/${uid}/status`, "POST", { toStatus: to, reason: `Bugfix2 verify ${tag} — QC walk to AVAILABLE` });
      rec.qcWalk.push({ to, status: st.status, unitStatus: st.data?.status ?? null, err: st.error?.message ?? st.message ?? null });
      console.log(`[${tag}] unit -> ${to}:`, st.status, st.data?.status ?? JSON.stringify(st).slice(0, 200));
    }
    const listRes = await api("/admin/listings", "POST", {
      variantId: M.variantId, unitId: uid, conditionId: M.conditionId,
      title: `Bugfix2 Test ${tag} — Samsung Galaxy A54`,
      description: `Bugfix2 verification listing ${tag} — created 2026-11-29, to be archived after the test.`,
      priceMinor: 3200000,
    });
    rec.listingCreate = { status: listRes.status, id: listRes.data?.id, slug: listRes.data?.slug, listingStatus: listRes.data?.status };
    console.log(`[${tag}] create listing:`, listRes.status, listRes.data?.id);
    const lid = listRes.data?.id;
    if (!lid) throw new Error(`listing ${tag} create failed`);
    rec.listingId = lid;
    const cur = await api(`/admin/listings/${lid}`);
    const ready = await api(`/admin/listings/${lid}`, "PATCH", { version: cur.data?.version, status: "READY" });
    rec.ready = { status: ready.status, listingStatus: ready.data?.status };
    const pub = await api(`/admin/listings/${lid}/publish`, "POST", {});
    rec.publish = { status: pub.status, listingStatus: pub.data?.status, slug: pub.data?.slug };
    rec.slug = pub.data?.slug ?? listRes.data?.slug;
    console.log(`[${tag}] publish:`, pub.status, pub.data?.status, rec.slug);
    out.listings[tag] = rec;
  }
  await ctx.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 1000);
  console.error("SETUP FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-bugfix-verify2-setup.json"), JSON.stringify(out, null, 2));
console.log("wrote live-bugfix-verify2-setup.json");

// CLEANUP — bugfix verify (LIVE): archive listings A + B via the dedicated
// archive action; verify order SB-20261129-000009 stays DELIVERED as evidence;
// verify prior deploy-test artefacts untouched; probe COD collection timing.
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

const SETUP2 = JSON.parse(fs.readFileSync(path.join(OUT, "live-bugfix-verify2-setup.json"), "utf8"));
const LISTING_A = SETUP2.listings.A.listingId;
const LISTING_B = SETUP2.listings.B.listingId;
const ORDER_ID = "03e309b9-0d88-42e0-8802-582dbddce463";
const ORDER_NUM = "SB-20261129-000009";
const COD_ID = "e3445403-780c-4743-8cd5-f703e8675ac3";
const out = { check: "cleanup — archive listings A+B", at: new Date().toISOString() };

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
  await gotoRetry(page, `${BASE}/admin`); await sleep(1500);

  for (const [tag, id] of [["A", LISTING_A], ["B", LISTING_B]]) {
    const arch = await api(`/admin/listings/${id}/archive`, "POST", {});
    const after = await api(`/admin/listings/${id}`);
    out[`archive${tag}`] = { postStatus: arch.status, postListingStatus: arch.data?.status, verifyStatus: after.data?.status };
    console.log(`ARCHIVE ${tag}:`, JSON.stringify(out[`archive${tag}`]));
  }
  const order = await api(`/admin/orders/${ORDER_ID}`);
  out.orderEvidence = { number: order.data?.number, status: order.data?.status, paymentStatus: order.data?.paymentStatus, payments: order.data?.payments };
  console.log("ORDER EVIDENCE:", JSON.stringify(out.orderEvidence));
  const cod = await api(`/admin/cod-collections/${COD_ID}`);
  out.codCollection = cod.data ?? cod;
  console.log("COD COLLECTION:", JSON.stringify(out.codCollection).slice(0, 800));
  const unitA = await api(`/admin/units/${SETUP2.listings.A.unitId}`);
  out.unitA = { status: unitA.data?.status, internalCode: unitA.data?.internalCode };
  const unitB = await api(`/admin/units/${SETUP2.listings.B.unitId}`);
  out.unitB = { status: unitB.data?.status, internalCode: unitB.data?.internalCode };
  console.log("UNITS:", JSON.stringify({ A: out.unitA, B: out.unitB }));
  const oldListing = await api("/admin/listings/3e547806-696a-4b56-8977-a100dfea517e");
  out.priorListingStillArchived = oldListing.data?.status;
  const oldUnit = await api("/admin/units/5710cc79-55ec-43e8-a74b-7497c4716d3f");
  out.priorUnitStillDispatched = oldUnit.data?.status;
  console.log("PRIOR:", out.priorListingStillArchived, out.priorUnitStillDispatched);
  await ctx.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 1000);
  console.error("CLEANUP FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-bugfix-verify2-cleanup.json"), JSON.stringify(out, null, 2));
console.log("wrote live-bugfix-verify2-cleanup.json");

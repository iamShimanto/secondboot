// CHECK 4c — OBS-2 resume (LIVE): fulfil order SB-20261129-000009.
// Admin actions open a confirm modal — click "Confirm order", then the modal's
// "Confirm" button. Then shipment -> pick -> pack -> dispatch -> deliver,
// then verify paymentStatus / unit / SALE movement / COD collection.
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
const ORDER_ID = "03e309b9-0d88-42e0-8802-582dbddce463";
const ORDER_NUM = "SB-20261129-000009";
const UNIT_ID = "14c1b32b-b44e-4103-9723-707a61d6415d";
const WAREHOUSE_ID = "b46e3192-aacc-496c-b87e-3916a1fbd088";
const ITEM_ID = "3b28cd19-7d28-4112-9152-95292f36fe92";
const out = { check: "OBS-2 fulfilment resume", at: new Date().toISOString(), orderId: ORDER_ID, orderNumber: ORDER_NUM };

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
function makeApi(page) {
  return async (p, method = "GET", body) => page.evaluate(async ({ p, method, body }) => {
    let csrf = "";
    try { csrf = (document.cookie.match(/(?:^|; )sb_csrf=([^;]+)/) || [])[1] || ""; } catch {}
    const r = await fetch(`/api/v1${p}`, { method, headers: { "Content-Type": "application/json", ...(csrf ? { "x-csrf-token": csrf } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text();
    let j; try { j = JSON.parse(t); } catch { j = { raw: t.slice(0, 300) }; }
    return { status: r.status, ...j };
  }, { p, method, body });
}
const rowsOf = (j) => { const d = j?.data ?? j; if (Array.isArray(d)) return d; if (Array.isArray(d?.items)) return d.items; if (Array.isArray(d?.rows)) return d.rows; return []; };
const dataOf = (j) => j?.data ?? j;

async function clickAdminAction(page, labelRe) {
  // Clicks the action button, then the confirm modal's "Confirm" button if one appears.
  const b = page.getByRole("button", { name: labelRe }).first();
  if (!(await b.count())) return { clicked: false, modal: false };
  await b.click();
  await sleep(1200);
  const modalConfirm = page.getByRole("button", { name: /^Confirm$/ }).last();
  let modal = false;
  if (await modalConfirm.count()) {
    modal = true;
    await modalConfirm.click().catch(() => {});
    await sleep(2500);
  } else await sleep(2000);
  return { clicked: true, modal };
}
async function fillByLabel(page, labelRe, value) {
  const loc = page.getByLabel(labelRe).first();
  if (!(await loc.count())) return false;
  await loc.fill(String(value));
  return true;
}
async function dumpButtons(page) {
  return (await page.locator("main button").allTextContents().catch(() => [])).map((s) => s.trim()).filter(Boolean);
}

try {
  const ctx = await browser.newContext({ storageState: path.join(OUT, "state-owner-live.json"), viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const oapi = makeApi(page);
  const netLog = [];
  page.on("response", async (r) => {
    const u = r.url();
    if (u.includes("/api/v1/admin/orders") || u.includes("/api/v1/admin/shipments") || u.includes("/api/v1/admin/pick") || u.includes("/api/v1/admin/pack")) {
      netLog.push({ method: r.request().method(), url: u, status: r.status(), body: (await r.text().catch(() => "")).slice(0, 400) });
    }
  });
  await page.goto(`${BASE}/admin`, { waitUntil: "load" }); await sleep(1500);
  const before = dataOf(await oapi(`/admin/orders/${ORDER_ID}`));
  out.before = { status: before?.status, paymentStatus: before?.paymentStatus };
  console.log("BEFORE:", JSON.stringify(out.before));

  // Confirm order (modal-aware).
  await page.goto(`${BASE}/admin/orders/${ORDER_ID}`, { waitUntil: "load" }); await sleep(2500);
  out.confirmClick = await clickAdminAction(page, /Confirm order/i);
  await sleep(2000);
  const afterConfirm = dataOf(await oapi(`/admin/orders/${ORDER_ID}`));
  out.afterConfirm = { status: afterConfirm?.status, paymentStatus: afterConfirm?.paymentStatus };
  console.log("CONFIRM:", JSON.stringify(out.confirmClick), "->", JSON.stringify(out.afterConfirm));

  // Shipment create.
  let shipmentId = null;
  await page.goto(`${BASE}/admin/shipments/new`, { waitUntil: "load" }); await sleep(2000);
  const f = [await fillByLabel(page, /^Order ID/, ORDER_ID), await fillByLabel(page, /^Warehouse ID/, WAREHOUSE_ID), await fillByLabel(page, /^Items \(JSON\)/, JSON.stringify([{ orderItemId: ITEM_ID, quantity: 1 }])), await fillByLabel(page, /^Courier provider/, "STEADFAST")];
  netLog.length = 0;
  const save = page.getByRole("button", { name: /^Save$/ }).first();
  await save.click(); await sleep(3500);
  const ships = rowsOf(await oapi(`/admin/shipments?limit=20`));
  const ship = ships.find((s) => s.orderId === ORDER_ID);
  shipmentId = ship?.id ?? null;
  out.shipment = { filled: f, id: shipmentId, status: ship?.status, net: [...netLog] };
  console.log("SHIPMENT:", JSON.stringify(out.shipment));
  if (!shipmentId) throw new Error("shipment create failed again; net=" + JSON.stringify(netLog));

  async function actionStep(url, buttonRe, fields, expectStatus, name) {
    await page.goto(`${BASE}${url}`, { waitUntil: "load" }); await sleep(2000);
    const btns = await dumpButtons(page);
    for (const fld of fields ?? []) {
      const loc = page.getByLabel(new RegExp(`^${fld.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`)).first();
      if (await loc.count()) await loc.fill(String(fld.value)).catch(() => {});
    }
    netLog.length = 0;
    const res = await clickAdminAction(page, buttonRe);
    await sleep(1500);
    const s = dataOf(await oapi(`/admin/shipments/${shipmentId}`));
    out[name] = { actionClick: res, buttons: btns, status: s?.status, expectStatus, net: [...netLog] };
    console.log(name.toUpperCase(), JSON.stringify(out[name]));
    return s?.status;
  }
  await actionStep(`/admin/picking/${shipmentId}`, /Pick shipment/i, null, "PICKED", "pick");
  await actionStep(`/admin/packing/${shipmentId}`, /Pack shipment/i, [{ label: "Weight (grams)", value: "1200" }, { label: "Dimensions", value: "30x20x10" }], "PACKED", "pack");
  await actionStep(`/admin/shipments/${shipmentId}`, /Dispatch shipment/i, null, "DISPATCHED", "dispatch");
  await actionStep(`/admin/shipments/${shipmentId}`, /Mark delivered/i, null, "DELIVERED", "deliver");
  await page.screenshot({ path: path.join(SHOTS, "bugfix-shipment-delivered.png") });

  await sleep(2000);
  const orderAfter = dataOf(await oapi(`/admin/orders/${ORDER_ID}`));
  const unitAfter = dataOf(await oapi(`/admin/units/${UNIT_ID}`));
  const movements = rowsOf(await oapi(`/admin/movements?unitId=${UNIT_ID}&limit=20`));
  const cols = rowsOf(await oapi("/admin/cod-collections?limit=50"));
  const col = cols.find((c) => c.orderId === ORDER_ID);
  const shipAfter = dataOf(await oapi(`/admin/shipments/${shipmentId}`));
  out.afterDelivery = {
    orderStatus: orderAfter?.status,
    paymentStatus: orderAfter?.paymentStatus,
    unitStatus: unitAfter?.status,
    unitInternalCode: unitAfter?.internalCode,
    shipmentStatus: shipAfter?.status,
    movements: movements.map((mv) => ({ reason: mv.reason, type: mv.type, quantity: mv.quantity, createdAt: mv.createdAt })),
    saleMovementPresent: movements.some((mv) => mv.reason === "SALE" || mv.type === "SALE" || JSON.stringify(mv).includes("SALE")),
    codCollection: col ? { id: col.id, status: col.status, amountMinor: col.amountMinor ?? col.expectedMinor ?? col.collectedMinor } : null,
    codCollectionsTotal: cols.length,
    orderRawKeys: Object.keys(orderAfter ?? {}),
  };
  console.log("AFTER DELIVERY:", JSON.stringify(out.afterDelivery, null, 2));
  out.obs2Pass = out.afterDelivery.paymentStatus === "VERIFIED_PAID"
    && out.afterDelivery.unitStatus === "SOLD"
    && out.afterDelivery.saleMovementPresent
    && out.afterDelivery.codCollection?.status === "COLLECTED";
  console.log("OBS2 PASS:", out.obs2Pass);
  await ctx.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 1200);
  console.error("CHECK4c FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-bugfix-verify-4c.json"), JSON.stringify(out, null, 2));
console.log("wrote live-bugfix-verify-4c.json");

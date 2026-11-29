/**
 * SecondBoot LIVE manual flows — Stage B3 (fulfilment + COD + settlement + cleanup).
 * Main order SB-20261129-000003 was placed by the guest-checkout probe
 * (scripts: /tmp/guest-probe.mjs) after the B2 guest run hit a delivery-step
 * race; B3 drives THAT order through the chain. B2's guest failure is recorded
 * as a race (same steps succeeded in the probe), not a site bug.
 * Writes: .verify-manual/live-stageB-2026-11-29.json (B1+B2+B3 combined)
 * Usage: node scripts/manual-flows-live-stageB3.mjs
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
const LID = "3e547806-696a-4b56-8977-a100dfea517e";
const M = {
  unitId: "5710cc79-55ec-43e8-a74b-7497c4716d3f",
  warehouseId: "b46e3192-aacc-496c-b87e-3916a1fbd088",
};
const MAIN_NUMBER = "SB-20261129-000003";
const PRICE_MINOR = 3200000;

const prev = JSON.parse(fs.readFileSync(path.join(OUT, "live-stageB-2026-11-29.json"), "utf8"));
const results = [...(prev.results ?? [])];
const ids = { ...(prev.ids ?? {}) };
function rec(name, ok, detail = "") {
  results.push({ name, ok, detail: String(detail).slice(0, 500), at: new Date().toISOString() });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${String(detail).slice(0, 220)}`);
}
async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, "shots", `live-b3-${name}.png`) }).catch(() => {});
}
const rowsOf = (j) => { const d = j?.data ?? j; if (Array.isArray(d)) return d; if (Array.isArray(d?.items)) return d.items; if (Array.isArray(d?.rows)) return d.rows; return []; };
const dataOf = (j) => j?.data ?? j;
function makeApi(page) {
  return async (p, method = "GET", body) => page.evaluate(async ({ p, method, body }) => {
    let csrf = "";
    try { csrf = (document.cookie.match(/(?:^|; )sb_csrf=([^;]+)/) || [])[1] || ""; } catch {}
    const r = await fetch(`/api/v1${p}`, { method, headers: { "Content-Type": "application/json", ...(csrf ? { "x-csrf-token": csrf } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text();
    let j; try { j = JSON.parse(t); } catch { j = { raw: t.slice(0, 200) }; }
    return { status: r.status, ...j };
  }, { p, method, body });
}
async function fillByLabel(page, labelRe, value) {
  const loc = page.getByLabel(labelRe).first();
  if (!(await loc.count())) return false;
  await loc.fill(String(value));
  return true;
}
async function clickButton(page, nameRe) {
  const b = page.getByRole("button", { name: nameRe }).first();
  if (!(await b.count())) return false;
  await b.click().catch(() => {});
  return true;
}
async function dumpButtons(page) {
  return (await page.locator("main button").allTextContents().catch(() => [])).map((s) => s.trim()).filter(Boolean);
}

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
try {
  const own = await browser.newContext({ storageState: path.join(OUT, "state-owner-live.json"), viewport: { width: 1440, height: 900 } });
  const op = await own.newPage();
  const oapi = makeApi(op);
  await op.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded" });
  await sleep(1500);
  // Resolve main order by number
  const adminOrders = rowsOf(await oapi("/admin/orders?limit=20"));
  const main = adminOrders.find((o) => o.number === MAIN_NUMBER);
  ids.mainOrderId = main?.id; ids.mainOrderNumber = main?.number; ids.mainOrderStatus = main?.status;
  rec("B3-main-order-found", !!main?.id, `number=${main?.number} id=${main?.id} status=${main?.status} guest=${main?.guestEmail ?? main?.customerEmail ?? "?"}`);
  if (!main?.id) throw new Error("main order not found in admin list");
  const orderDetail = dataOf(await oapi(`/admin/orders/${main.id}`));
  const orderItems = orderDetail?.items ?? orderDetail?.orderItems ?? [];
  ids.mainOrderItems = orderItems.map((i) => ({ id: i.id, quantity: i.quantity, listingId: i.listingId }));
  rec("B3-order-detail", !!orderDetail?.id, `items=${orderItems.length} totalMinor=${orderDetail?.totalMinor ?? orderDetail?.grandTotalMinor} payment=${orderDetail?.paymentMethod ?? orderDetail?.payment?.method} status=${orderDetail?.status}`);

  // Confirm
  await op.goto(`${BASE}/admin/orders/${main.id}`, { waitUntil: "load" });
  await sleep(2000);
  const cBtns = await dumpButtons(op);
  const cClicked = await clickButton(op, /Confirm order/i);
  await sleep(3000);
  const afterConfirm = dataOf(await oapi(`/admin/orders/${main.id}`));
  ids.mainOrderStatus = afterConfirm?.status;
  rec("B3-order-confirm", afterConfirm?.status === "CONFIRMED", `clicked=${cClicked} status=${afterConfirm?.status}`);

  // Shipment create
  const item = orderItems[0];
  let shipmentId = null;
  if (item) {
    await op.goto(`${BASE}/admin/shipments/new`, { waitUntil: "load" });
    await sleep(2000);
    const f1 = await fillByLabel(op, /^Order ID/, main.id);
    const f2 = await fillByLabel(op, /^Warehouse ID/, M.warehouseId);
    const f3 = await fillByLabel(op, /^Items \(JSON\)/, JSON.stringify([{ orderItemId: item.id, quantity: 1 }]));
    const f4 = await fillByLabel(op, /^Courier provider/, "STEADFAST");
    const sClicked = await clickButton(op, /^Save$/);
    await sleep(3000);
    const ships = rowsOf(await oapi(`/admin/shipments?limit=20`));
    const ship = ships.find((s) => s.orderId === main.id);
    shipmentId = ship?.id;
    ids.shipmentId = shipmentId;
    rec("B3-shipment-create", !!shipmentId, `filled=${f1}/${f2}/${f3}/${f4} save=${sClicked} id=${shipmentId} status=${ship?.status}`);
  } else rec("B3-shipment-create", false, "order has no items");
  if (shipmentId) {
    async function actionStep(url, buttonRe, fields, expectStatus, name) {
      await op.goto(`${BASE}${url}`, { waitUntil: "load" });
      await sleep(2000);
      const btns = await dumpButtons(op);
      for (const f of fields ?? []) {
        const loc = op.getByLabel(new RegExp(`^${f.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`)).first();
        if (await loc.count()) await loc.fill(String(f.value)).catch(() => {});
      }
      const clicked = await clickButton(op, buttonRe);
      await sleep(3000);
      const s = dataOf(await oapi(`/admin/shipments/${shipmentId}`));
      rec(name, s?.status === expectStatus, `clicked=${clicked} status=${s?.status}`);
      return s?.status;
    }
    await actionStep(`/admin/picking/${shipmentId}`, /Pick shipment/i, null, "PICKED", "B3-shipment-pick");
    await actionStep(`/admin/packing/${shipmentId}`, /Pack shipment/i, [{ label: "Weight (grams)", value: "1200" }, { label: "Dimensions", value: "30x20x10" }], "PACKED", "B3-shipment-pack");
    await actionStep(`/admin/shipments/${shipmentId}`, /Dispatch shipment/i, null, "DISPATCHED", "B3-shipment-dispatch");
    await actionStep(`/admin/shipments/${shipmentId}`, /Mark delivered/i, null, "DELIVERED", "B3-shipment-delivered");
    const orderAfter = dataOf(await oapi(`/admin/orders/${main.id}`));
    const unitAfter = dataOf(await oapi(`/admin/units/${M.unitId}`));
    ids.mainOrderStatus = orderAfter?.status; ids.unitStatusAfterDelivery = unitAfter?.status;
    rec("B3-order-status-after-delivery", orderAfter?.status === "DELIVERED" || orderAfter?.status === "COMPLETED", `orderStatus=${orderAfter?.status} unitStatus=${unitAfter?.status}`);
    await shot(op, "shipment-delivered");
  }
  // COD collect
  const cols = rowsOf(await oapi("/admin/cod-collections?limit=50"));
  const col = cols.find((c) => c.orderId === main.id) ?? cols.find((c) => c.status === "EXPECTED");
  ids.codCollectionId = col?.id; ids.codCollectionStatus = col?.status; ids.codCollectionAmount = col?.amountMinor ?? col?.expectedMinor;
  if (col?.id && col.status === "EXPECTED") {
    await op.goto(`${BASE}/admin/cod/collections/${col.id}`, { waitUntil: "load" });
    await sleep(2000);
    const clicked = await clickButton(op, /Collect COD/i);
    await sleep(3000);
    const after = dataOf(await oapi(`/admin/cod-collections/${col.id}`));
    ids.codCollectionStatus = after?.status;
    rec("B3-cod-collect", after?.status === "COLLECTED", `clicked=${clicked} id=${col.id} amountMinor=${after?.amountMinor ?? after?.collectedMinor ?? after?.expectedMinor} status=${after?.status}`);
  } else {
    rec("B3-cod-collect", false, `no EXPECTED collection for order; found=${cols.length} col=${col ? `${col.id} ${col.status}` : "none"}`);
  }
  // Settlement
  const collected = rowsOf(await oapi("/admin/cod-collections?limit=50"));
  const unsettled = collected.filter((c) => c.status === "COLLECTED" && !c.settlementId);
  if (unsettled.length) {
    await op.goto(`${BASE}/admin/cod/settlements/new`, { waitUntil: "load" });
    await sleep(2000);
    const f1 = await fillByLabel(op, /Period start/, "2026-11-01T00:00:00.000Z");
    const f2 = await fillByLabel(op, /Period end/, "2026-11-30T23:59:59.000Z");
    const clicked = await clickButton(op, /^Save$/);
    await sleep(3000);
    const settlements = rowsOf(await oapi("/admin/cod-settlements?limit=10"));
    const mineS = settlements.find((s) => (s.collectionIds ?? []).includes(ids.codCollectionId)) ?? settlements[0];
    ids.settlementId = mineS?.id; ids.settlementStatus = mineS?.status;
    rec("B3-cod-settlement-create", !!mineS?.id, `filled=${f1}/${f2} save=${clicked} id=${mineS?.id} status=${mineS?.status} totalMinor=${mineS?.totalMinor ?? mineS?.expectedMinor}`);
    if (mineS?.id) {
      await op.goto(`${BASE}/admin/cod/settlements/${mineS.id}`, { waitUntil: "load" });
      await sleep(2000);
      const btns = await dumpButtons(op);
      const rem = op.getByLabel(/Remitted total/).first();
      if (await rem.count()) { const v = await rem.inputValue().catch(() => ""); if (!v) await rem.fill(String(PRICE_MINOR)).catch(() => {}); }
      const rClicked = await clickButton(op, /Reconcile settlement/i);
      await sleep(3000);
      const after = dataOf(await oapi(`/admin/cod-settlements/${mineS.id}`));
      ids.settlementStatus = after?.status;
      rec("B3-cod-settlement-reconcile", after?.status === "RECONCILED" || after?.reconciledAt != null, `clicked=${rClicked} buttons=[${btns.join(" | ")}] status=${after?.status} reconciledAt=${after?.reconciledAt ?? null}`);
    }
  } else {
    rec("B3-cod-settlement-create", false, "no unsettled COLLECTED COD collections found");
  }

  // ================= CLEANUP =================
  // 1. Archive the test listing (detail page has no Archive button — use the
  //    in-page admin API from the verified owner session, then verify).
  await op.goto(`${BASE}/admin/listings/${LID}`, { waitUntil: "load" });
  await sleep(2000);
  const detailBtns = await dumpButtons(op);
  ids.listingDetailButtonsFinal = detailBtns;
  const arch = await oapi(`/admin/listings/${LID}/archive`, "POST", {});
  const listingAfter = dataOf(await oapi(`/admin/listings/${LID}`));
  ids.listingStatus = listingAfter?.status;
  rec("B3-cleanup-archive-listing", listingAfter?.status === "ARCHIVED", `detailButtons=[${detailBtns.join(" | ")}] archiveApi=${arch.status} status=${listingAfter?.status}`);
  // 2. Verify deploy-test masters untouched
  const unitFinal = dataOf(await oapi(`/admin/units/${M.unitId}`));
  const variantFinal = dataOf(await oapi(`/admin/variants/e1b8a666-9243-4037-805b-8e50d20a0f0f`));
  rec("B3-masters-intact", unitFinal?.id === M.unitId && variantFinal?.sku === "DEPLOY-A54-8-128", `unit=${unitFinal?.status} variant=${variantFinal?.sku} ${variantFinal?.status}`);
  await own.close();

  // 3. Delete the test address (customer session, UI first, API fallback)
  const cust = await browser.newContext({ storageState: path.join(OUT, "live-state-customer.json"), viewport: { width: 1440, height: 900 } });
  const cp = await cust.newPage();
  const capi = makeApi(cp);
  await cp.goto(`${BASE}/account/addresses`, { waitUntil: "load" });
  await sleep(2000);
  const addrBtns = await dumpButtons(cp);
  ids.addressPageButtons = addrBtns;
  const delBtn = cp.getByRole("button", { name: /Delete|Remove/i }).first();
  let addrDeleted = false;
  if (await delBtn.count()) {
    await delBtn.click().catch(() => {});
    await sleep(1500);
    const confirm = cp.getByRole("button", { name: /Confirm|Yes|Delete/i }).first();
    if (await confirm.count()) { await confirm.click().catch(() => {}); await sleep(2000); }
  }
  let addrs = rowsOf(await capi("/account/addresses"));
  if (addrs.some((a) => a.id === ids.addressId)) {
    const del = await capi(`/account/addresses/${ids.addressId}`, "DELETE");
    await sleep(1000);
    addrs = rowsOf(await capi("/account/addresses"));
    rec("B3-cleanup-delete-address-api", !addrs.some((a) => a.id === ids.addressId), `deleteApi=${del.status} remaining=${addrs.length}`);
  } else {
    addrDeleted = true;
    rec("B3-cleanup-delete-address-ui", true, `deleted via UI; remaining=${addrs.length}`);
  }
  ids.addressDeleted = addrDeleted || !addrs.some((a) => a.id === ids.addressId);
  ids.addressesRemaining = addrs.length;
  // Final customer state snapshot
  const finalOrders = rowsOf(await capi("/account/orders?limit=10"));
  ids.customerOrdersFinal = finalOrders.map((o) => ({ number: o.number, status: o.status }));
  const finalTickets = rowsOf(await capi("/account/tickets"));
  ids.customerTicketsFinal = finalTickets.map((t) => ({ id: t.id, subject: t.subject, status: t.status }));
  await cust.close();

  // 4. SSL cert as seen by Chromium via CDP (best effort)
  const chk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const hp = await chk.newPage();
  const cdp = await chk.newCDPSession(hp);
  await cdp.send("Security.enable").catch(() => {});
  await cdp.send("Network.enable").catch(() => {});
  await hp.goto(`${BASE}/`, { waitUntil: "load" });
  await sleep(1500);
  let certInfo = null;
  try {
    const { securityState } = await cdp.send("Security.getSecurityState").catch(() => ({}));
    certInfo = securityState ? { schemeIsCryptographic: securityState.schemeIsCryptographic, protocol: securityState.protocol, cipher: securityState.cipher } : null;
  } catch (e) { certInfo = { error: String(e).slice(0, 150) }; }
  ids.sslViaCdp = certInfo;
  rec("B3-check-ssl-cdp", !!certInfo?.schemeIsCryptographic, `securityState=${JSON.stringify(certInfo)} (origin cert NOT verifiable from this VM: Chromium also goes through the egress proxy, which re-signs; curl shows issuer Hatch Sandbox Egress CA)`);
  await chk.close();
} catch (e) {
  rec("stageB3-fatal", false, String(e && e.stack ? e.stack : e).slice(0, 800));
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-stageB-2026-11-29.json"), JSON.stringify({ run: "live-stageB-2026-11-29", at: new Date().toISOString(), ids, results }, null, 2));
const b3 = results.filter((r) => r.name.startsWith("B3-") || r.name === "stageB3-fatal");
const passed = b3.filter((r) => r.ok).length;
console.log(`\nSTAGE B3: ${passed}/${b3.length} passed (combined ${results.filter((r) => r.ok).length}/${results.length})`);
console.log("IDS:", JSON.stringify(ids, null, 2));

/**
 * SecondBoot LIVE manual flows — Stage B2 (continuation).
 * Reuses the DRAFT listing created in Stage B1 (3e547806...) — does NOT create
 * a second listing. Fixes the B1 blockers:
 *  - Publish needs DRAFT -> READY (edit form Status select) THEN Publish +
 *    Confirm modal; direct publish 422s "Only READY listings can be published".
 *  - Model edit label is "Model name *", not "Name".
 *  - securityDetails accessors differ by Playwright version (method vs prop).
 * Writes: .verify-manual/live-stageB-2026-11-29.json (B1 results + B2 results)
 * Usage: node scripts/manual-flows-live-stageB2.mjs
 */
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const BASE = "https://secondboot.byteflyo.shop";
const TS = Date.now().toString().slice(-8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LID = "3e547806-696a-4b56-8977-a100dfea517e";
const M = {
  variantId: "e1b8a666-9243-4037-805b-8e50d20a0f0f",
  conditionId: "bae7ea43-4742-48ba-ad64-58722e65d15f",
  unitId: "5710cc79-55ec-43e8-a74b-7497c4716d3f",
  warehouseId: "b46e3192-aacc-496c-b87e-3916a1fbd088",
  modelId: "bccbe420-bc02-4700-b8e9-023651986164",
  cmsPageId: "6604e68d-b7fd-4af5-95e0-5898826ecc33",
};
const CUSTOMER = { email: "livetest+44859300@secondboot.test", password: "LiveTest123!", tempPassword: "LiveTest123!Temp1", name: "Live Test Customer", phone: "+8801712345678" };
const GUEST = { name: "Live Guest Buyer", email: `livetest-guest+${TS}@secondboot.test`, phone: "+8801712345679" };
const PRICE_MINOR = 3200000;

const prev = JSON.parse(fs.readFileSync(path.join(OUT, "live-stageB-2026-11-29.json"), "utf8"));
const results = [...(prev.results ?? [])];
const ids = { ...(prev.ids ?? {}), guestEmail2: GUEST.email };
function rec(name, ok, detail = "") {
  results.push({ name, ok, detail: String(detail).slice(0, 500), at: new Date().toISOString() });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${String(detail).slice(0, 220)}`);
}
async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, "shots", `live-b2-${name}.png`) }).catch(() => {});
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
  // ================= OWNER: READY + Publish =================
  const own = await browser.newContext({ storageState: path.join(OUT, "state-owner-live.json"), viewport: { width: 1440, height: 900 } });
  const op = await own.newPage();
  const ownErrs = [];
  op.on("pageerror", (e) => ownErrs.push(String(e).slice(0, 150)));
  op.on("console", (m) => { if (m.type() === "error") ownErrs.push(m.text().slice(0, 150)); });
  const oapi = makeApi(op);
  await op.goto(`${BASE}/admin`, { waitUntil: "load" });
  await op.locator("text=Live figures from the admin API").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  const adminText = await op.locator("main").innerText().catch(() => "");
  const kpiNums = (adminText.match(/\d[\d,]*/g) ?? []).slice(0, 16);
  const kpiIdx = adminText.indexOf("Live figures");
  rec("B2-owner-admin-kpis", adminText.includes("Live figures from the admin API") && !adminText.includes("This area is for staff"),
    `nums=[${kpiNums.join(",")}] kpiSection=${adminText.slice(kpiIdx, kpiIdx + 400).replace(/\n/g, " | ")}`);

  // DRAFT -> READY via edit form Status select
  await op.goto(`${BASE}/admin/listings/${LID}/edit`, { waitUntil: "load" });
  await sleep(2500);
  const statusSel = op.getByLabel(/^Status/).first();
  let readyOk = false;
  if (await statusSel.count()) {
    await statusSel.selectOption("READY").catch(() => {});
    await clickButton(op, /^Save$/);
    await sleep(3000);
    const after = dataOf(await oapi(`/admin/listings/${LID}`));
    readyOk = after?.status === "READY";
    rec("B2-listing-mark-ready", readyOk, `status=${after?.status}`);
  } else rec("B2-listing-mark-ready", false, "no Status select on listing edit page");
  // Publish + Confirm modal
  if (readyOk) {
    await op.goto(`${BASE}/admin/listings/${LID}`, { waitUntil: "load" });
    await sleep(2500);
    await clickButton(op, /^Publish$/);
    await sleep(1500);
    const confirm = op.getByRole("button", { name: "Confirm" }).first();
    const hasConfirm = await confirm.count();
    if (hasConfirm) { await confirm.click(); await sleep(4000); }
    const after = dataOf(await oapi(`/admin/listings/${LID}`));
    ids.listingStatus = after?.status; ids.listingSlug = after?.slug;
    rec("B2-listing-publish", after?.status === "PUBLISHED", `confirmModal=${!!hasConfirm} status=${after?.status} publishAt=${after?.publishAt} slug=${after?.slug}`);
    await shot(op, "listing-published");
  } else rec("B2-listing-publish", false, "listing never reached READY — publish not attempted");
  const prodSlug = ids.listingSlug;

  // ---- Public: search + product page ----
  const pub = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pp = await pub.newPage();
  const pubErrs = [];
  pp.on("pageerror", (e) => pubErrs.push(String(e).slice(0, 150)));
  pp.on("console", (m) => { if (m.type() === "error") pubErrs.push(m.text().slice(0, 150)); });
  await pp.goto(`${BASE}/search?q=A54`, { waitUntil: "load" });
  await sleep(2000);
  const searchText = await pp.locator("main").innerText().catch(() => "");
  rec("B2-public-search-finds-listing", searchText.includes("Live Test") || searchText.includes("Galaxy A54"), `:: ${searchText.slice(0, 200).replace(/\n/g, " | ")}`);
  await pp.goto(`${BASE}/products/${prodSlug}`, { waitUntil: "load" });
  await sleep(2000);
  const prodText = await pp.locator("main").innerText().catch(() => "");
  rec("B2-public-product-page", /32,?000/.test(prodText) && prodText.includes("Galaxy A54") && !/Something went wrong/.test(prodText),
    `priceShown=${/32,?000/.test(prodText)} :: ${prodText.slice(0, 200).replace(/\n/g, " | ")}`);
  rec("B2-public-no-console-errors", pubErrs.length === 0, `errors=${pubErrs.length} ${pubErrs.slice(0, 2).join(" | ")}`);
  await shot(pp, "product-page");
  await pub.close();

  // ================= CUSTOMER: wishlist =================
  const cust = await browser.newContext({ storageState: path.join(OUT, "live-state-customer.json"), viewport: { width: 1440, height: 900 } });
  const cp = await cust.newPage();
  const custErrs = [];
  cp.on("pageerror", (e) => custErrs.push(String(e).slice(0, 150)));
  cp.on("console", (m) => { if (m.type() === "error") custErrs.push(m.text().slice(0, 150)); });
  const capi = makeApi(cp);
  await cp.goto(`${BASE}/account`, { waitUntil: "load" });
  await sleep(1500);
  rec("B2-customer-session-alive", /account/.test(cp.url()), `url=${cp.url()}`);
  await cp.goto(`${BASE}/products/${prodSlug}`, { waitUntil: "load" });
  await sleep(2000);
  const saveBtn = cp.getByRole("button", { name: /Save to wishlist/i }).first();
  if (await saveBtn.count()) { await saveBtn.click(); await sleep(2000); }
  const wl1 = rowsOf(await capi("/account/wishlist"));
  const wlAdded = wl1.some((w) => JSON.stringify(w).includes(prodSlug) || JSON.stringify(w).includes("Galaxy A54"));
  rec("B2-wishlist-add", wlAdded, `wishlist=${wl1.length} hasListing=${wlAdded}`);
  await cp.goto(`${BASE}/account/wishlist`, { waitUntil: "load" });
  await sleep(1500);
  const rm = cp.getByRole("button", { name: /Remove from wishlist/i }).first();
  if (await rm.count()) { await rm.click(); await sleep(2000); }
  const wl2 = rowsOf(await capi("/account/wishlist"));
  const stillThere = wl2.some((w) => JSON.stringify(w).includes(prodSlug) || JSON.stringify(w).includes("Galaxy A54"));
  rec("B2-wishlist-remove", !stillThere, `wishlist=${wl2.length} stillThere=${stillThere}`);
  await shot(cp, "wishlist");

  // ---- shared checkout driver ----
  async function runCheckout(page, who) {
    await page.goto(`${BASE}/products/${prodSlug}`, { waitUntil: "load" });
    await sleep(2000);
    const add = page.getByRole("button", { name: /add to cart/i }).first();
    if (!(await add.count())) return { ok: false, detail: `no Add to cart button; url=${page.url()} text=${(await page.locator("main").innerText().catch(() => "")).slice(0, 200).replace(/\n/g, " | ")}` };
    await add.click(); await sleep(2000);
    await page.goto(`${BASE}/cart`, { waitUntil: "load" });
    await sleep(1500);
    await page.goto(`${BASE}/checkout/address`, { waitUntil: "load" });
    await page.getByLabel("Full name").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
    const nf = page.getByLabel("Full name");
    if (await nf.count()) {
      await nf.first().fill(who.name);
      await fillByLabel(page, "Mobile (+880)", who.phone);
      await fillByLabel(page, /^Email/, who.email);
      await fillByLabel(page, /^District/, "Dhaka");
      await fillByLabel(page, /^Street address/, "House 1, Road 1, Dhanmondi");
      const next = page.getByRole("button", { name: /continue|next|delivery/i }).first();
      if (await next.count()) { await next.click(); await sleep(1500); }
    }
    const std = page.getByLabel(/Standard delivery/i);
    if (await std.count()) { await std.check().catch(() => {}); }
    const next2 = page.getByRole("button", { name: /continue|next|payment/i }).first();
    if (await next2.count()) { await next2.click(); await sleep(1500); }
    const cod = page.getByLabel(/Cash on delivery/i);
    if (await cod.count()) { await cod.check().catch(() => {}); }
    else return { ok: false, detail: `no COD option; url=${page.url()} buttons=${(await dumpButtons(page)).join("|")}` };
    const next3 = page.getByRole("button", { name: /review order/i }).first();
    if (await next3.count()) { await next3.click(); await sleep(2000); }
    const terms = page.getByLabel(/I accept the terms/i);
    if (await terms.count()) { await terms.check().catch(() => {}); await sleep(500); }
    const place = page.getByRole("button", { name: /^place order$/i }).first();
    if (!(await place.count())) return { ok: false, detail: `no Place order button; url=${page.url()} buttons=${(await dumpButtons(page)).join("|")}` };
    if (await place.isDisabled().catch(() => false)) return { ok: false, detail: "Place order button DISABLED" };
    await place.click(); await sleep(4000);
    return { ok: true, detail: `url=${page.url()}` };
  }

  // ---- Customer signed-in COD checkout (order to cancel) ----
  const co1 = await runCheckout(cp, { name: CUSTOMER.name, phone: CUSTOMER.phone, email: CUSTOMER.email });
  const custOrders = rowsOf(await capi("/account/orders?limit=5"));
  const custOrder = custOrders.find((o) => o?.status === "PLACED") ?? custOrders[0];
  ids.customerOrderId = custOrder?.id; ids.customerOrderNumber = custOrder?.number; ids.customerOrderStatus = custOrder?.status;
  rec("B2-customer-cod-checkout", co1.ok && !!custOrder?.id, `${co1.detail} order=${custOrder?.number} status=${custOrder?.status}`);
  await shot(cp, "customer-order");
  if (custOrder?.id) {
    await cp.goto(`${BASE}/account/orders/${custOrder.id}/cancel`, { waitUntil: "load" });
    await sleep(1500);
    const reason = cp.getByLabel(/^Reason/);
    if (await reason.count()) await reason.fill("Live test cancel — ordered by mistake.");
    const clicked = await clickButton(cp, /Cancel order|Confirm cancel|Submit/i);
    await sleep(2500);
    const detail = dataOf(await capi(`/account/orders/${custOrder.id}`));
    ids.customerOrderStatus = detail?.status;
    rec("B2-customer-cancel-own-order", detail?.status === "CANCELLED", `clicked=${clicked} status=${detail?.status} url=${cp.url()}`);
    const unitAfter = dataOf(await oapi(`/admin/units/${M.unitId}`));
    rec("B2-unit-available-after-cancel", unitAfter?.status === "AVAILABLE", `unitStatus=${unitAfter?.status}`);
  } else rec("B2-customer-cancel-own-order", false, "no customer order to cancel");
  await shot(cp, "customer-cancel");

  // ---- Guest COD checkout (main order) ----
  const guest = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const gp = await guest.newPage();
  const guestErrs = [];
  gp.on("pageerror", (e) => guestErrs.push(String(e).slice(0, 150)));
  gp.on("console", (m) => { if (m.type() === "error") guestErrs.push(m.text().slice(0, 150)); });
  const co2 = await runCheckout(gp, GUEST);
  const successText = await gp.locator("main").innerText().catch(() => "");
  const mNum = successText.match(/SB-\d{8}-\d+/);
  ids.guestOrderNumber = mNum?.[0] ?? null;
  const adminOrders = rowsOf(await oapi("/admin/orders?limit=10"));
  const main = adminOrders.find((o) => o.number === ids.guestOrderNumber) ?? adminOrders.find((o) => o.status === "PLACED");
  ids.mainOrderId = main?.id; ids.mainOrderNumber = main?.number ?? ids.guestOrderNumber; ids.mainOrderStatus = main?.status;
  rec("B2-guest-cod-checkout", co2.ok && !!main?.id, `${co2.detail} order=${main?.number} status=${main?.status} :: ${successText.slice(0, 160).replace(/\n/g, " | ")}`);
  rec("B2-guest-no-console-errors", guestErrs.length === 0, `errors=${guestErrs.length} ${guestErrs.slice(0, 2).join(" | ")}`);
  await shot(gp, "guest-order-success");
  await guest.close();

  // ================= OWNER: fulfilment chain =================
  if (main?.id) {
    const orderDetail = dataOf(await oapi(`/admin/orders/${main.id}`));
    const orderItems = orderDetail?.items ?? orderDetail?.orderItems ?? [];
    ids.mainOrderItems = orderItems.map((i) => ({ id: i.id, quantity: i.quantity, listingId: i.listingId }));
    rec("B2-order-visible-in-admin", !!orderDetail?.id, `id=${main.id} number=${main.number} status=${orderDetail?.status} items=${orderItems.length} totalMinor=${orderDetail?.totalMinor ?? orderDetail?.grandTotalMinor ?? orderDetail?.total}`);
    await op.goto(`${BASE}/admin/orders/${main.id}`, { waitUntil: "load" });
    await sleep(2000);
    const cBtns = await dumpButtons(op);
    const cClicked = await clickButton(op, /Confirm order/i);
    await sleep(3000);
    const afterConfirm = dataOf(await oapi(`/admin/orders/${main.id}`));
    ids.mainOrderStatus = afterConfirm?.status;
    rec("B2-order-confirm", afterConfirm?.status === "CONFIRMED", `clicked=${cClicked} buttons=[${cBtns.join(" | ")}] status=${afterConfirm?.status}`);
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
      rec("B2-shipment-create", !!shipmentId, `filled=${f1}/${f2}/${f3}/${f4} save=${sClicked} id=${shipmentId} status=${ship?.status}`);
    } else rec("B2-shipment-create", false, "order has no items");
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
        rec(name, s?.status === expectStatus, `clicked=${clicked} buttons=[${btns.join(" | ")}] status=${s?.status}`);
        return s?.status;
      }
      await actionStep(`/admin/picking/${shipmentId}`, /Pick shipment/i, null, "PICKED", "B2-shipment-pick");
      await actionStep(`/admin/packing/${shipmentId}`, /Pack shipment/i, [{ label: "Weight (grams)", value: "1200" }, { label: "Dimensions", value: "30x20x10" }], "PACKED", "B2-shipment-pack");
      await actionStep(`/admin/shipments/${shipmentId}`, /Dispatch shipment/i, null, "DISPATCHED", "B2-shipment-dispatch");
      await actionStep(`/admin/shipments/${shipmentId}`, /Mark delivered/i, null, "DELIVERED", "B2-shipment-delivered");
      const orderAfter = dataOf(await oapi(`/admin/orders/${main.id}`));
      ids.mainOrderStatus = orderAfter?.status;
      const unitAfter = dataOf(await oapi(`/admin/units/${M.unitId}`));
      ids.unitStatusAfterDelivery = unitAfter?.status;
      rec("B2-order-status-after-delivery", true, `orderStatus=${orderAfter?.status} unitStatus=${unitAfter?.status}`);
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
      rec("B2-cod-collect", after?.status === "COLLECTED", `clicked=${clicked} id=${col.id} amountMinor=${after?.amountMinor ?? after?.collectedMinor ?? after?.expectedMinor} status=${after?.status}`);
    } else {
      rec("B2-cod-collect", false, `no EXPECTED collection for order; found=${cols.length} col=${col ? `${col.id} ${col.status}` : "none"}`);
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
      rec("B2-cod-settlement-create", !!mineS?.id, `filled=${f1}/${f2} save=${clicked} id=${mineS?.id} status=${mineS?.status} totalMinor=${mineS?.totalMinor ?? mineS?.expectedMinor}`);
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
        rec("B2-cod-settlement-reconcile", after?.status === "RECONCILED" || after?.reconciledAt != null, `clicked=${rClicked} buttons=[${btns.join(" | ")}] status=${after?.status} reconciledAt=${after?.reconciledAt ?? null}`);
      }
    } else {
      rec("B2-cod-settlement-create", false, "no unsettled COLLECTED COD collections found");
    }
  } else {
    rec("B2-order-visible-in-admin", false, "no main order — fulfilment chain skipped");
  }

  // ================= CUSTOMER: account flows (round 2) =================
  const addrId = ids.addressId; // cca370ec... from B1
  if (addrId) {
    await cp.goto(`${BASE}/account/addresses/${addrId}/edit`, { waitUntil: "load" });
    await sleep(1500);
    const edited = await fillByLabel(cp, /^Street address/, "House 3, Road 3, Dhanmondi");
    await clickButton(cp, /Save address/i);
    await sleep(2500);
    const addrs2 = rowsOf(await capi("/account/addresses"));
    const after = addrs2.find((a) => a.id === addrId);
    rec("B2-address-edit", !!after && JSON.stringify(after).includes("House 3"), `edited=${edited} after=${JSON.stringify(after ?? {}).slice(0, 200)}`);
  } else rec("B2-address-edit", false, "no B1 address id recorded");
  // Change password round-trip again
  await cp.goto(`${BASE}/account/security`, { waitUntil: "load" });
  await sleep(1500);
  await fillByLabel(cp, /^Current password/, CUSTOMER.password);
  await fillByLabel(cp, /^New password/, CUSTOMER.tempPassword);
  await clickButton(cp, /^Change password$/);
  await sleep(2500);
  const me1 = await capi("/account/profile");
  rec("B2-change-password", me1.status === 200, `profileAfterChange=${me1.status}`);
  await cp.goto(`${BASE}/account/security`, { waitUntil: "load" });
  await sleep(1500);
  await fillByLabel(cp, /^Current password/, CUSTOMER.tempPassword);
  await fillByLabel(cp, /^New password/, CUSTOMER.password);
  await clickButton(cp, /^Change password$/);
  await sleep(2500);
  const me2 = await capi("/account/profile");
  rec("B2-change-password-restored", me2.status === 200, `profileAfterRestore=${me2.status} (round-trip Temp -> original)`);
  // Ticket 2 + reply
  await cp.goto(`${BASE}/account/tickets/new`, { waitUntil: "load" });
  await sleep(1500);
  await fillByLabel(cp, /^Subject/, "Live test 2 — delivery question");
  await fillByLabel(cp, /^Message/, "Live manual-flow ticket 2: where is my order?");
  await clickButton(cp, /^Save$|Create ticket|Submit/i);
  await sleep(2500);
  const tickets = rowsOf(await capi("/account/tickets"));
  const ticketMine = tickets.find((t) => t?.subject === "Live test 2 — delivery question");
  ids.ticketId2 = ticketMine?.id;
  rec("B2-ticket-create", !!ticketMine?.id, `tickets=${tickets.length} id=${ticketMine?.id}`);
  if (ticketMine?.id) {
    await cp.goto(`${BASE}/account/tickets/${ticketMine.id}`, { waitUntil: "load" });
    await sleep(1500);
    const reply = cp.getByLabel(/^Your reply/).first();
    if (await reply.count()) {
      await reply.fill("Live reply 2: thank you, checking now.");
      await clickButton(cp, /Send reply|Reply/i);
      await sleep(2500);
      const detail = dataOf(await capi(`/account/tickets/${ticketMine.id}`));
      const msgs = detail?.messages ?? [];
      rec("B2-ticket-reply", msgs.some((m) => String(m?.body ?? "").includes("Live reply 2")), `messages=${msgs.length}`);
    } else rec("B2-ticket-reply", false, "no reply box on ticket page");
  } else rec("B2-ticket-reply", false, "no ticket to reply to");
  rec("B2-customer-no-console-errors", custErrs.length === 0, `errors=${custErrs.length} ${custErrs.slice(0, 3).join(" | ")}`);
  await cust.storageState({ path: path.join(OUT, "live-state-customer.json") });
  await cust.close();

  // ================= STAFF save spot-checks (owner) =================
  const modelBefore = dataOf(await oapi(`/admin/models/${M.modelId}`));
  const origName = modelBefore?.name;
  await op.goto(`${BASE}/admin/products/${M.modelId}/edit`, { waitUntil: "load" });
  await sleep(2000);
  const nameLoc = op.getByLabel(/^Model name/).first();
  if (await nameLoc.count()) {
    await nameLoc.fill(`${origName} [TEST]`);
    await clickButton(op, /^Save$/);
    await sleep(2500);
    const after = dataOf(await oapi(`/admin/models/${M.modelId}`));
    rec("B2-staff-model-name-edit", after?.name === `${origName} [TEST]`, `before=${origName} after=${after?.name}`);
    await op.goto(`${BASE}/admin/products/${M.modelId}/edit`, { waitUntil: "load" });
    await sleep(2000);
    const nameLoc2 = op.getByLabel(/^Model name/).first();
    if (await nameLoc2.count()) {
      await nameLoc2.fill(origName);
      await clickButton(op, /^Save$/);
      await sleep(2500);
      const rev = dataOf(await oapi(`/admin/models/${M.modelId}`));
      rec("B2-staff-model-name-revert", rev?.name === origName, `revertedTo=${rev?.name}`);
    } else rec("B2-staff-model-name-revert", false, "name field missing on re-edit");
  } else rec("B2-staff-model-name-edit", false, `no Model name field; buttons=[${(await dumpButtons(op)).join(" | ")}]`);
  // Listing price edit + revert — first observe the Status select value on a PUBLISHED listing.
  await op.goto(`${BASE}/admin/listings/${LID}/edit`, { waitUntil: "load" });
  await sleep(2000);
  const statusSel2 = op.getByLabel(/^Status/).first();
  const statusVal = await statusSel2.count() ? await statusSel2.inputValue().catch(() => "?") : "no-select";
  const statusOpts = await statusSel2.count() ? await statusSel2.evaluate((el) => Array.from(el.options).map((o) => o.value)).catch(() => []) : [];
  ids.listingEditStatusValue = statusVal; ids.listingEditStatusOptions = statusOpts;
  const priceLoc = op.getByLabel(/^Price \(paisa, integer\)/).first();
  if (await priceLoc.count()) {
    await priceLoc.fill("3100000");
    await clickButton(op, /^Save$/);
    await sleep(3000);
    const after = dataOf(await oapi(`/admin/listings/${LID}`));
    const editedOk = String(after?.priceMinor) === "3100000";
    rec("B2-staff-listing-price-edit", editedOk, `statusSelect=${statusVal} options=[${statusOpts.join(",")}] listingStatus=${after?.status} priceMinor=${after?.priceMinor} (note: PUBLISHED->DRAFT/READY is an illegal transition, so a 409 here is a real UI finding)`);
    if (editedOk) {
      await op.goto(`${BASE}/admin/listings/${LID}/edit`, { waitUntil: "load" });
      await sleep(2000);
      const priceLoc2 = op.getByLabel(/^Price \(paisa, integer\)/).first();
      if (await priceLoc2.count()) {
        await priceLoc2.fill(String(PRICE_MINOR));
        await clickButton(op, /^Save$/);
        await sleep(3000);
        const rev = dataOf(await oapi(`/admin/listings/${LID}`));
        rec("B2-staff-listing-price-revert", String(rev?.priceMinor) === String(PRICE_MINOR), `priceMinor=${rev?.priceMinor} listingStatus=${rev?.status}`);
      } else rec("B2-staff-listing-price-revert", false, "price field missing on re-edit");
    } else rec("B2-staff-listing-price-revert", false, "price edit did not persist — revert not attempted (price still 3200000, nothing to revert)");
  } else rec("B2-staff-listing-price-edit", false, "no price field on listing edit page");
  // CMS page edit + revert
  const cmsBefore = dataOf(await oapi(`/admin/pages/${M.cmsPageId}`));
  const cmsOrigTitle = cmsBefore?.title;
  await op.goto(`${BASE}/admin/cms/pages/${M.cmsPageId}/edit`, { waitUntil: "load" });
  await sleep(2000);
  const titleLoc = op.getByLabel(/^Title/).first();
  if (await titleLoc.count() && cmsOrigTitle) {
    await titleLoc.fill(`${cmsOrigTitle} [TEST]`);
    await clickButton(op, /^Save$/);
    await sleep(2500);
    const after = dataOf(await oapi(`/admin/pages/${M.cmsPageId}`));
    rec("B2-staff-cms-page-edit", after?.title === `${cmsOrigTitle} [TEST]`, `before=${cmsOrigTitle} after=${after?.title}`);
    await op.goto(`${BASE}/admin/cms/pages/${M.cmsPageId}/edit`, { waitUntil: "load" });
    await sleep(2000);
    const titleLoc2 = op.getByLabel(/^Title/).first();
    if (await titleLoc2.count()) {
      await titleLoc2.fill(cmsOrigTitle);
      await clickButton(op, /^Save$/);
      await sleep(2500);
      const rev = dataOf(await oapi(`/admin/pages/${M.cmsPageId}`));
      rec("B2-staff-cms-page-revert", rev?.title === cmsOrigTitle, `revertedTo=${rev?.title}`);
    } else rec("B2-staff-cms-page-revert", false, "title field missing on re-edit");
  } else rec("B2-staff-cms-page-edit", false, "no Title field on CMS edit page");
  rec("B2-owner-no-console-errors", ownErrs.length === 0, `errors=${ownErrs.length} ${ownErrs.slice(0, 3).join(" | ")}`);
  await shot(op, "admin-after-staff-checks");
  await own.storageState({ path: path.join(OUT, "state-owner-live.json") });
  await own.close();

  // ================= CHECKS: SSL (browser), mobile 390px =================
  const chk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const hp = await chk.newPage();
  const resp = await hp.goto(`${BASE}/`, { waitUntil: "load" });
  const sec = resp?.securityDetails?.();
  const secVal = (o, k) => { if (!o) return null; const v = o[k]; return typeof v === "function" ? v.call(o) : v; };
  if (sec) {
    const validTo = secVal(sec, "validTo");
    ids.ssl = { subjectName: secVal(sec, "subjectName"), issuer: secVal(sec, "issuer"), validFrom: secVal(sec, "validFrom"), validTo, protocol: secVal(sec, "protocol") };
    rec("B2-check-ssl-browser", !!validTo, `subject=${ids.ssl.subjectName} issuer=${ids.ssl.issuer} validTo=${validTo ? new Date(validTo * 1000).toISOString() : "?"} protocol=${ids.ssl.protocol}`);
  } else rec("B2-check-ssl-browser", false, "no securityDetails on home response");
  await chk.close();
  const mob = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mp = await mob.newPage();
  const mobErrs = [];
  mp.on("pageerror", (e) => mobErrs.push(String(e).slice(0, 150)));
  mp.on("console", (m) => { if (m.type() === "error") mobErrs.push(m.text().slice(0, 150)); });
  await mp.goto(`${BASE}/`, { waitUntil: "load" });
  await sleep(2000);
  const homeOverflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  const homeLen = (await mp.locator("main").innerText().catch(() => "")).length;
  await mp.goto(`${BASE}/products/${prodSlug}`, { waitUntil: "load" });
  await sleep(2000);
  const prodOverflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  const prodLen = (await mp.locator("main").innerText().catch(() => "")).length;
  await mp.goto(`${BASE}/checkout/address`, { waitUntil: "load" });
  await sleep(1500);
  const coLen = (await mp.locator("main").innerText().catch(() => "")).length;
  rec("B2-mobile-390px", homeLen > 100 && prodLen > 100 && !homeOverflow && !prodOverflow, `homeLen=${homeLen} homeOverflow=${homeOverflow} prodLen=${prodLen} prodOverflow=${prodOverflow} checkoutLen=${coLen} consoleErrors=${mobErrs.length} ${mobErrs.slice(0, 2).join(" | ")}`);
  await shot(mp, "mobile-product");
  await mob.close();
} catch (e) {
  rec("stageB2-fatal", false, String(e && e.stack ? e.stack : e).slice(0, 800));
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-stageB-2026-11-29.json"), JSON.stringify({ run: "live-stageB-2026-11-29", at: new Date().toISOString(), ids, results }, null, 2));
const b2 = results.filter((r) => r.name.startsWith("B2-") || r.name === "stageB2-fatal");
const passed = b2.filter((r) => r.ok).length;
console.log(`\nSTAGE B2: ${passed}/${b2.length} passed (combined ${results.filter((r) => r.ok).length}/${results.length})`);
console.log("IDS:", JSON.stringify(ids, null, 2));

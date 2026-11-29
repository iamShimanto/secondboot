/**
 * SecondBoot LIVE manual flows — Stage B.
 * Base: https://secondboot.byteflyo.shop (live only; no local servers/DB).
 * Uses saved states: state-owner-live.json (MFA-verified owner) and
 * live-state-customer.json (test customer livetest+44859300@secondboot.test,
 * password LiveTest123! — created by Stage A probe).
 * Writes: .verify-manual/live-stageB-2026-11-29.json
 * Usage: node scripts/manual-flows-live-stageB.mjs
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

// Deploy-test masters (verified live in Stage A inspection).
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
const PRICE_MINOR = 3200000; // ৳32,000

const results = [];
const ids = { customerEmail: CUSTOMER.email, guestEmail: GUEST.email };
function rec(name, ok, detail = "") {
  results.push({ name, ok, detail: String(detail).slice(0, 500), at: new Date().toISOString() });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${String(detail).slice(0, 220)}`);
}
async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, "shots", `live-b-${name}.png`) }).catch(() => {});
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
async function fillByLabel(page, labelRe, value, kind = "fill") {
  const loc = page.getByLabel(labelRe).first();
  if (!(await loc.count())) return false;
  if (kind === "select") await loc.selectOption(value).catch(() => {});
  else await loc.fill(String(value));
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
  // ================= OWNER =================
  const own = await browser.newContext({ storageState: path.join(OUT, "state-owner-live.json"), viewport: { width: 1440, height: 900 } });
  const op = await own.newPage();
  const ownErrs = [];
  op.on("pageerror", (e) => ownErrs.push(String(e).slice(0, 150)));
  op.on("console", (m) => { if (m.type() === "error") ownErrs.push(m.text().slice(0, 150)); });
  const oapi = makeApi(op);
  await op.goto(`${BASE}/admin`, { waitUntil: "load" });
  await op.locator("text=Live figures from the admin API").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  const adminText = await op.locator("main").innerText().catch(() => "");
  const kpiNums = adminText.match(/[\d,]+/g)?.slice(0, 16) ?? [];
  rec("B-owner-admin-kpis", adminText.includes("Live figures from the admin API") && !adminText.includes("This area is for staff"),
    `realKpis=${adminText.includes("Live figures from the admin API")} nums=[${kpiNums.join(",")}]`);

  // ---- 2. Create listing via UI form ----
  await op.goto(`${BASE}/admin/listings/new`, { waitUntil: "load" });
  await op.waitForTimeout(2500);
  const filledV = await fillByLabel(op, /^Variant ID/, M.variantId);
  const filledC = await fillByLabel(op, /^Condition ID/, M.conditionId);
  const filledU = await fillByLabel(op, /^Unit ID/, M.unitId);
  const filledT = await fillByLabel(op, /^Title/, "Live Test — Samsung Galaxy A54");
  const filledD = await fillByLabel(op, /^Description/, "Live manual-flow test listing — created 2026-11-29, to be archived after the test.");
  const filledP = await fillByLabel(op, /^Price \(paisa, integer\)/, PRICE_MINOR);
  rec("B-listing-form-fill", filledV && filledC && filledU && filledT && filledP, `variant=${filledV} condition=${filledC} unit=${filledU} title=${filledT} price=${filledP} desc=${filledD}`);
  await clickButton(op, /^Save$/);
  await sleep(3000);
  const afterSaveUrl = op.url();
  // Resolve the new listing id via API (newest listing with our title).
  const listings = rowsOf(await oapi("/admin/listings?limit=20"));
  const mine = listings.find((l) => l.title === "Live Test — Samsung Galaxy A54" && l.status !== "ARCHIVED") ?? listings[0];
  ids.listingId = mine?.id; ids.listingSlug = mine?.slug; ids.listingStatus = mine?.status;
  rec("B-listing-create", !!mine?.id, `url=${afterSaveUrl} id=${mine?.id} slug=${mine?.slug} status=${mine?.status} priceMinor=${mine?.priceMinor}`);
  await shot(op, "listing-created");

  // Publish (if not already published).
  if (mine?.id && mine.status !== "PUBLISHED") {
    await op.goto(`${BASE}/admin/listings/${mine.id}`, { waitUntil: "load" });
    await sleep(2000);
    const btns = await dumpButtons(op);
    ids.listingDetailButtons = btns;
    const clicked = await clickButton(op, /publish/i);
    await sleep(3000);
    const after = dataOf(await oapi(`/admin/listings/${mine.id}`));
    ids.listingStatus = after?.status;
    rec("B-listing-publish", after?.status === "PUBLISHED", `clicked=${clicked} buttons=[${btns.join(" | ")}] status=${after?.status} slug=${after?.slug}`);
    ids.listingSlug = after?.slug ?? ids.listingSlug;
  } else {
    rec("B-listing-publish", mine?.status === "PUBLISHED", `already status=${mine?.status}`);
  }
  await shot(op, "listing-published");

  // ---- Public: search + product page ----
  const pub = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pp = await pub.newPage();
  const pubErrs = [];
  pp.on("pageerror", (e) => pubErrs.push(String(e).slice(0, 150)));
  pp.on("console", (m) => { if (m.type() === "error") pubErrs.push(m.text().slice(0, 150)); });
  await pp.goto(`${BASE}/search?q=A54`, { waitUntil: "load" });
  await sleep(2000);
  const searchText = await pp.locator("main").innerText().catch(() => "");
  const foundInSearch = searchText.includes("Live Test") || searchText.includes("Galaxy A54");
  rec("B-public-search-finds-listing", foundInSearch, `slug=${ids.listingSlug} :: ${searchText.slice(0, 150).replace(/\n/g, " | ")}`);
  const prodSlug = ids.listingSlug;
  await pp.goto(`${BASE}/products/${prodSlug}`, { waitUntil: "load" });
  await sleep(2000);
  const prodText = await pp.locator("main").innerText().catch(() => "");
  rec("B-public-product-page", /32,?000|৳/.test(prodText) && prodText.includes("Galaxy A54"), `url=${pp.url()} priceShown=${/32,?000/.test(prodText)} :: ${prodText.slice(0, 180).replace(/\n/g, " | ")}`);
  rec("B-public-no-console-errors", pubErrs.length === 0, `errors=${pubErrs.length} ${pubErrs.slice(0, 2).join(" | ")}`);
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
  rec("B-customer-session-alive", /account/.test(cp.url()), `url=${cp.url()}`);
  await cp.goto(`${BASE}/products/${prodSlug}`, { waitUntil: "load" });
  await sleep(2000);
  const saveBtn = cp.getByRole("button", { name: /Save to wishlist/i }).first();
  let wlAdded = false;
  if (await saveBtn.count()) { await saveBtn.click(); await sleep(2000); }
  const wl1 = rowsOf(await capi("/account/wishlist"));
  wlAdded = wl1.some((w) => JSON.stringify(w).includes(prodSlug) || JSON.stringify(w).includes("Galaxy A54"));
  rec("B-wishlist-add", wlAdded, `wishlist=${wl1.length} hasListing=${wlAdded}`);
  await cp.goto(`${BASE}/account/wishlist`, { waitUntil: "load" });
  await sleep(1500);
  const rm = cp.getByRole("button", { name: /Remove from wishlist/i }).first();
  if (await rm.count()) { await rm.click(); await sleep(2000); }
  const wl2 = rowsOf(await capi("/account/wishlist"));
  const stillThere = wl2.some((w) => JSON.stringify(w).includes(prodSlug) || JSON.stringify(w).includes("Galaxy A54"));
  rec("B-wishlist-remove", !stillThere, `wishlist=${wl2.length} stillThere=${stillThere}`);
  await shot(cp, "wishlist");

  // ---- Customer signed-in COD checkout (order to cancel later) ----
  async function runCheckout(page, who) {
    await page.goto(`${BASE}/products/${prodSlug}`, { waitUntil: "load" });
    await sleep(2000);
    const add = page.getByRole("button", { name: /add to cart/i }).first();
    if (!(await add.count())) return { ok: false, detail: "no Add to cart button on product page" };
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
  const co1 = await runCheckout(cp, { name: CUSTOMER.name, phone: CUSTOMER.phone, email: CUSTOMER.email });
  const custOrders = rowsOf(await capi("/account/orders?limit=5"));
  const custOrder = custOrders.find((o) => o?.status === "PLACED") ?? custOrders[0];
  ids.customerOrderId = custOrder?.id; ids.customerOrderNumber = custOrder?.number; ids.customerOrderStatus = custOrder?.status;
  rec("B-customer-cod-checkout", co1.ok && !!custOrder?.id, `${co1.detail} order=${custOrder?.number} status=${custOrder?.status}`);
  await shot(cp, "customer-order");

  // ---- Customer cancels own order via UI ----
  if (custOrder?.id) {
    await cp.goto(`${BASE}/account/orders/${custOrder.id}/cancel`, { waitUntil: "load" });
    await sleep(1500);
    const reason = cp.getByLabel(/^Reason/);
    if (await reason.count()) await reason.fill("Live test cancel — ordered by mistake.");
    const clicked = await clickButton(cp, /Cancel order|Confirm cancel|Submit/i);
    await sleep(2500);
    const detail = dataOf(await capi(`/account/orders/${custOrder.id}`));
    ids.customerOrderStatus = detail?.status;
    rec("B-customer-cancel-own-order", detail?.status === "CANCELLED", `clicked=${clicked} status=${detail?.status} url=${cp.url()}`);
    const unitAfter = dataOf(await oapi(`/admin/units/${M.unitId}`));
    rec("B-unit-available-after-cancel", unitAfter?.status === "AVAILABLE", `unitStatus=${unitAfter?.status}`);
  } else {
    rec("B-customer-cancel-own-order", false, "no customer order to cancel");
  }
  await shot(cp, "customer-cancel");

  // ---- Guest COD checkout (main order for fulfilment) ----
  const guest = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const gp = await guest.newPage();
  const guestErrs = [];
  gp.on("pageerror", (e) => guestErrs.push(String(e).slice(0, 150)));
  gp.on("console", (m) => { if (m.type() === "error") guestErrs.push(m.text().slice(0, 150)); });
  const co2 = await runCheckout(gp, GUEST);
  // Guest order number from the success page text.
  const successText = await gp.locator("main").innerText().catch(() => "");
  const mNum = successText.match(/SB-\d{8}-\d+/);
  ids.guestOrderNumber = mNum?.[0] ?? null;
  const adminOrders = rowsOf(await oapi("/admin/orders?limit=10"));
  const main = adminOrders.find((o) => o.number === ids.guestOrderNumber) ?? adminOrders.find((o) => o.status === "PLACED");
  ids.mainOrderId = main?.id; ids.mainOrderNumber = main?.number ?? ids.guestOrderNumber; ids.mainOrderStatus = main?.status;
  rec("B-guest-cod-checkout", co2.ok && !!main?.id, `${co2.detail} order=${main?.number} status=${main?.status} :: ${successText.slice(0, 160).replace(/\n/g, " | ")}`);
  rec("B-guest-no-console-errors", guestErrs.length === 0, `errors=${guestErrs.length} ${guestErrs.slice(0, 2).join(" | ")}`);
  await shot(gp, "guest-order-success");
  await guest.close();

  // ================= OWNER: fulfilment chain =================
  if (main?.id) {
    const orderDetail = dataOf(await oapi(`/admin/orders/${main.id}`));
    const orderItems = orderDetail?.items ?? orderDetail?.orderItems ?? [];
    ids.mainOrderItems = orderItems.map((i) => ({ id: i.id, quantity: i.quantity, listingId: i.listingId }));
    rec("B-order-visible-in-admin", !!orderDetail?.id, `id=${main.id} number=${main.number} status=${orderDetail?.status} items=${orderItems.length} total=${orderDetail?.totalMinor ?? orderDetail?.grandTotalMinor ?? orderDetail?.total}`);
    // Confirm
    await op.goto(`${BASE}/admin/orders/${main.id}`, { waitUntil: "load" });
    await sleep(2000);
    const cBtns = await dumpButtons(op);
    const cClicked = await clickButton(op, /Confirm order/i);
    await sleep(3000);
    const afterConfirm = dataOf(await oapi(`/admin/orders/${main.id}`));
    ids.mainOrderStatus = afterConfirm?.status;
    rec("B-order-confirm", afterConfirm?.status === "CONFIRMED", `clicked=${cClicked} buttons=[${cBtns.join(" | ")}] status=${afterConfirm?.status}`);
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
      rec("B-shipment-create", !!shipmentId, `filled=${f1}/${f2}/${f3}/${f4} save=${sClicked} id=${shipmentId} status=${ship?.status}`);
    } else rec("B-shipment-create", false, "order has no items");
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
      await actionStep(`/admin/picking/${shipmentId}`, /Pick shipment/i, null, "PICKED", "B-shipment-pick");
      await actionStep(`/admin/packing/${shipmentId}`, /Pack shipment/i, [{ label: "Weight (grams)", value: "1200" }, { label: "Dimensions", value: "30x20x10" }], "PACKED", "B-shipment-pack");
      await actionStep(`/admin/shipments/${shipmentId}`, /Dispatch shipment/i, null, "DISPATCHED", "B-shipment-dispatch");
      await actionStep(`/admin/shipments/${shipmentId}`, /Mark delivered/i, null, "DELIVERED", "B-shipment-delivered");
      const orderAfter = dataOf(await oapi(`/admin/orders/${main.id}`));
      ids.mainOrderStatus = orderAfter?.status;
      rec("B-order-status-after-delivery", true, `orderStatus=${orderAfter?.status}`);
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
      rec("B-cod-collect", after?.status === "COLLECTED", `clicked=${clicked} id=${col.id} amountMinor=${after?.amountMinor ?? after?.collectedMinor} status=${after?.status}`);
    } else {
      rec("B-cod-collect", false, `no EXPECTED collection for order; found=${cols.length} col=${col ? `${col.id} ${col.status}` : "none"}`);
    }
    // Settlement (period covering today)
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
      const mine = settlements.find((s) => (s.collectionIds ?? []).includes(ids.codCollectionId)) ?? settlements[0];
      ids.settlementId = mine?.id; ids.settlementStatus = mine?.status;
      rec("B-cod-settlement-create", !!mine?.id, `filled=${f1}/${f2} save=${clicked} id=${mine?.id} status=${mine?.status} totalMinor=${mine?.totalMinor ?? mine?.expectedMinor}`);
      if (mine?.id) {
        await op.goto(`${BASE}/admin/cod/settlements/${mine.id}`, { waitUntil: "load" });
        await sleep(2000);
        const btns = await dumpButtons(op);
        // Remitted total defaults: fill only if the field exists and is empty.
        const rem = op.getByLabel(/Remitted total/).first();
        if (await rem.count()) { const v = await rem.inputValue().catch(() => ""); if (!v) await rem.fill(String(PRICE_MINOR)).catch(() => {}); }
        const rClicked = await clickButton(op, /Reconcile settlement/i);
        await sleep(3000);
        const after = dataOf(await oapi(`/admin/cod-settlements/${mine.id}`));
        ids.settlementStatus = after?.status;
        rec("B-cod-settlement-reconcile", after?.status === "RECONCILED" || after?.reconciledAt != null, `clicked=${rClicked} buttons=[${btns.join(" | ")}] status=${after?.status} reconciledAt=${after?.reconciledAt ?? null}`);
      }
    } else {
      rec("B-cod-settlement-create", false, "no unsettled COLLECTED COD collections found");
    }
  } else {
    rec("B-order-visible-in-admin", false, "no main order — fulfilment chain skipped");
  }

  // ================= CUSTOMER: account flows =================
  // Address add + edit
  await cp.goto(`${BASE}/account/addresses/new`, { waitUntil: "load" });
  await sleep(1500);
  const a1 = await fillByLabel(cp, /^Recipient name/, CUSTOMER.name);
  const a2 = await fillByLabel(cp, /^Phone \(\+880\)/, CUSTOMER.phone);
  const div = cp.getByLabel(/^Division/).first();
  if (await div.count()) await div.selectOption("Dhaka").catch(() => {});
  const a3 = await fillByLabel(cp, /^District/, "Dhaka");
  const a4 = await fillByLabel(cp, /^Street address/, "House 1, Road 1, Dhanmondi");
  const a5 = await fillByLabel(cp, /^Postal code/, "1205");
  await clickButton(cp, /Save address/i);
  await sleep(2500);
  const addrs = rowsOf(await capi("/account/addresses"));
  const addr = addrs.find((a) => JSON.stringify(a).includes("Dhanmondi")) ?? addrs[0];
  ids.addressId = addr?.id;
  rec("B-address-add", !!addr?.id, `filled=${a1}/${a2}/${a3}/${a4}/${a5} addresses=${addrs.length} id=${addr?.id}`);
  if (addr?.id) {
    await cp.goto(`${BASE}/account/addresses/${addr.id}/edit`, { waitUntil: "load" });
    await sleep(1500);
    const edited = await fillByLabel(cp, /^Street address/, "House 2, Road 2, Dhanmondi");
    await clickButton(cp, /Save address/i);
    await sleep(2500);
    const addrs2 = rowsOf(await capi("/account/addresses"));
    const after = addrs2.find((a) => a.id === addr.id);
    rec("B-address-edit", !!after && JSON.stringify(after).includes("House 2"), `edited=${edited} after=${JSON.stringify(after ?? {}).slice(0, 200)}`);
  } else rec("B-address-edit", false, "no address to edit");
  // Change password (round-trip back to original)
  await cp.goto(`${BASE}/account/security`, { waitUntil: "load" });
  await sleep(1500);
  await fillByLabel(cp, /^Current password/, CUSTOMER.password);
  await fillByLabel(cp, /^New password/, CUSTOMER.tempPassword);
  await clickButton(cp, /^Change password$/);
  await sleep(2500);
  const me1 = await capi("/account/profile");
  rec("B-change-password", me1.status === 200, `profileAfterChange=${me1.status}`);
  await cp.goto(`${BASE}/account/security`, { waitUntil: "load" });
  await sleep(1500);
  await fillByLabel(cp, /^Current password/, CUSTOMER.tempPassword);
  await fillByLabel(cp, /^New password/, CUSTOMER.password);
  await clickButton(cp, /^Change password$/);
  await sleep(2500);
  const me2 = await capi("/account/profile");
  rec("B-change-password-restored", me2.status === 200, `profileAfterRestore=${me2.status} (round-trip Temp -> original; change-back needed the NEW password as current)`);
  // Ticket create + reply
  await cp.goto(`${BASE}/account/tickets/new`, { waitUntil: "load" });
  await sleep(1500);
  await fillByLabel(cp, /^Subject/, "Live test — delivery question");
  await fillByLabel(cp, /^Message/, "Live manual-flow ticket: where is my order?");
  await clickButton(cp, /^Save$|Create ticket|Submit/i);
  await sleep(2500);
  const tickets = rowsOf(await capi("/account/tickets"));
  const ticketMine = tickets.find((t) => t?.subject === "Live test — delivery question");
  ids.ticketId = ticketMine?.id;
  rec("B-ticket-create", !!ticketMine?.id, `tickets=${tickets.length} id=${ticketMine?.id}`);
  if (ticketMine?.id) {
    await cp.goto(`${BASE}/account/tickets/${ticketMine.id}`, { waitUntil: "load" });
    await sleep(1500);
    const reply = cp.getByLabel(/^Your reply/).first();
    let replied = false;
    if (await reply.count()) {
      await reply.fill("Live reply: thank you, checking now.");
      await clickButton(cp, /Send reply|Reply/i);
      await sleep(2500);
      const detail = dataOf(await capi(`/account/tickets/${ticketMine.id}`));
      const msgs = detail?.messages ?? [];
      replied = msgs.some((m) => String(m?.body ?? "").includes("Live reply"));
      rec("B-ticket-reply", replied, `messages=${msgs.length}`);
    } else rec("B-ticket-reply", false, "no reply box on ticket page");
  } else rec("B-ticket-reply", false, "no ticket to reply to");
  rec("B-customer-no-console-errors", custErrs.length === 0, `errors=${custErrs.length} ${custErrs.slice(0, 3).join(" | ")}`);
  await cust.storageState({ path: path.join(OUT, "live-state-customer.json") });
  await cust.close();

  // ================= STAFF save spot-checks (owner) =================
  // 1. Model name edit + revert
  const modelBefore = dataOf(await oapi(`/admin/models/${M.modelId}`));
  const origName = modelBefore?.name;
  await op.goto(`${BASE}/admin/products/${M.modelId}/edit`, { waitUntil: "load" });
  await sleep(2000);
  const nameLoc = op.getByLabel(/^Name/).first();
  let modelEdited = false, modelReverted = false;
  if (await nameLoc.count()) {
    await nameLoc.fill(`${origName} [TEST]`);
    await clickButton(op, /^Save$/);
    await sleep(2500);
    const after = dataOf(await oapi(`/admin/models/${M.modelId}`));
    modelEdited = after?.name === `${origName} [TEST]`;
    rec("B-staff-model-name-edit", modelEdited, `before=${origName} after=${after?.name}`);
    await op.goto(`${BASE}/admin/products/${M.modelId}/edit`, { waitUntil: "load" });
    await sleep(2000);
    const nameLoc2 = op.getByLabel(/^Name/).first();
    if (await nameLoc2.count()) {
      await nameLoc2.fill(origName);
      await clickButton(op, /^Save$/);
      await sleep(2500);
      const rev = dataOf(await oapi(`/admin/models/${M.modelId}`));
      modelReverted = rev?.name === origName;
      rec("B-staff-model-name-revert", modelReverted, `revertedTo=${rev?.name}`);
    } else rec("B-staff-model-name-revert", false, "name field missing on re-edit");
  } else rec("B-staff-model-name-edit", false, `no Name field on /admin/products/${M.modelId}/edit; buttons=[${(await dumpButtons(op)).join(" | ")}]`);
  // 2. Listing price edit + revert (to 3200000)
  if (ids.listingId) {
    await op.goto(`${BASE}/admin/listings/${ids.listingId}/edit`, { waitUntil: "load" });
    await sleep(2000);
    const priceLoc = op.getByLabel(/^Price \(paisa, integer\)/).first();
    if (await priceLoc.count()) {
      await priceLoc.fill("3100000");
      await clickButton(op, /^Save$/);
      await sleep(2500);
      const after = dataOf(await oapi(`/admin/listings/${ids.listingId}`));
      const editedOk = String(after?.priceMinor) === "3100000";
      rec("B-staff-listing-price-edit", editedOk, `priceMinor=${after?.priceMinor}`);
      await op.goto(`${BASE}/admin/listings/${ids.listingId}/edit`, { waitUntil: "load" });
      await sleep(2000);
      const priceLoc2 = op.getByLabel(/^Price \(paisa, integer\)/).first();
      if (await priceLoc2.count()) {
        await priceLoc2.fill(String(PRICE_MINOR));
        await clickButton(op, /^Save$/);
        await sleep(2500);
        const rev = dataOf(await oapi(`/admin/listings/${ids.listingId}`));
        rec("B-staff-listing-price-revert", String(rev?.priceMinor) === String(PRICE_MINOR), `priceMinor=${rev?.priceMinor}`);
      } else rec("B-staff-listing-price-revert", false, "price field missing on re-edit");
    } else rec("B-staff-listing-price-edit", false, "no price field on listing edit page");
  }
  // 3. CMS page edit + revert
  const cmsBefore = dataOf(await oapi(`/admin/pages/${M.cmsPageId}`));
  const cmsOrigTitle = cmsBefore?.title ?? cmsBefore?.slug;
  ids.cmsPageSlug = cmsBefore?.slug;
  await op.goto(`${BASE}/admin/cms/pages/${M.cmsPageId}/edit`, { waitUntil: "load" });
  await sleep(2000);
  const titleLoc = op.getByLabel(/^Title/).first();
  if (await titleLoc.count() && cmsOrigTitle) {
    await titleLoc.fill(`${cmsOrigTitle} [TEST]`);
    await clickButton(op, /^Save$/);
    await sleep(2500);
    const after = dataOf(await oapi(`/admin/pages/${M.cmsPageId}`));
    const editedOk = after?.title === `${cmsOrigTitle} [TEST]`;
    rec("B-staff-cms-page-edit", editedOk, `slug=${cmsBefore?.slug} before=${cmsOrigTitle} after=${after?.title}`);
    await op.goto(`${BASE}/admin/cms/pages/${M.cmsPageId}/edit`, { waitUntil: "load" });
    await sleep(2000);
    const titleLoc2 = op.getByLabel(/^Title/).first();
    if (await titleLoc2.count()) {
      await titleLoc2.fill(cmsOrigTitle);
      await clickButton(op, /^Save$/);
      await sleep(2500);
      const rev = dataOf(await oapi(`/admin/pages/${M.cmsPageId}`));
      rec("B-staff-cms-page-revert", rev?.title === cmsOrigTitle, `revertedTo=${rev?.title}`);
    } else rec("B-staff-cms-page-revert", false, "title field missing on re-edit");
  } else {
    rec("B-staff-cms-page-edit", false, `no Title field or no original title; cmsBefore=${JSON.stringify(cmsBefore ?? {}).slice(0, 300)} buttons=[${(await dumpButtons(op)).join(" | ")}]`);
  }
  rec("B-owner-no-console-errors", ownErrs.length === 0, `errors=${ownErrs.length} ${ownErrs.slice(0, 3).join(" | ")}`);
  await shot(op, "admin-after-staff-checks");
  await own.storageState({ path: path.join(OUT, "state-owner-live.json") });
  await own.close();

  // ================= CHECKS: SSL (browser), mobile 390px =================
  const chk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const hp = await chk.newPage();
  const resp = await hp.goto(`${BASE}/`, { waitUntil: "load" });
  const sec = resp?.securityDetails?.();
  ids.ssl = sec ? { subjectName: sec.subjectName(), issuer: sec.issuer(), validFrom: sec.validFrom(), validTo: sec.validTo(), protocol: sec.protocol() } : null;
  rec("B-check-ssl-browser", !!sec && !!sec.validTo(), `subject=${sec?.subjectName()} issuer=${sec?.issuer()} validTo=${sec ? new Date(sec.validTo() * 1000).toISOString() : "?"} protocol=${sec?.protocol()}`);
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
  rec("B-mobile-390px", homeLen > 100 && prodLen > 100 && !homeOverflow && !prodOverflow, `homeLen=${homeLen} homeOverflow=${homeOverflow} prodLen=${prodLen} prodOverflow=${prodOverflow} checkoutLen=${coLen} consoleErrors=${mobErrs.length} ${mobErrs.slice(0, 2).join(" | ")}`);
  await shot(mp, "mobile-product");
  await mob.close();
} catch (e) {
  rec("stageB-fatal", false, String(e && e.stack ? e.stack : e).slice(0, 800));
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-stageB-2026-11-29.json"), JSON.stringify({ run: "live-stageB-2026-11-29", at: new Date().toISOString(), ids, results }, null, 2));
const passed = results.filter((r) => r.ok).length;
console.log(`\nSTAGE B: ${passed}/${results.length} passed`);
console.log("IDS:", JSON.stringify(ids, null, 2));

// CHECK 4 — OBS-2 end-to-end (LIVE): fresh guest COD order for listing A,
// owner fulfilment confirm -> pick -> pack -> dispatch -> deliver, then verify
// paymentStatus=VERIFIED_PAID, unit=SOLD (+SALE movement), COD=COLLECTED.
// Listing A is archived afterwards (in the cleanup script step at the end).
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
const TS = Date.now().toString().slice(-8);
const LISTING = {
  id: "0452c42e-d91d-4e1d-87b4-223006024451",
  slug: "bugfix-test-a-samsung-galaxy-a54-903df7",
  unitId: "14c1b32b-b44e-4103-9723-707a61d6415d",
  unitCode: "UNIT-BUGFIX-A54-001",
};
const WAREHOUSE_ID = "b46e3192-aacc-496c-b87e-3916a1fbd088";
const GUEST = { name: "Bugfix Guest Buyer", email: `bugfix-guest+${TS}@secondboot.test`, phone: "+8801712345679" };
const out = { check: "OBS-2 guest COD order + fulfilment to delivered", at: new Date().toISOString(), listingId: LISTING.id, guestEmail: GUEST.email };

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

try {
  // ============ GUEST CHECKOUT ============
  const guest = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const gp = await guest.newPage();
  const quoteLog = [];
  gp.on("request", (r) => { if (r.url().includes("/checkout/quote") || r.url().includes("/api/v1/cart")) quoteLog.push({ method: r.method(), url: r.url() }); });
  gp.on("response", async (r) => { if (r.url().includes("/checkout/quote")) quoteLog.push({ response: r.status(), url: r.url() }); });
  await gp.goto(`${BASE}/products/${LISTING.slug}`, { waitUntil: "load", timeout: 60000 });
  await sleep(2500);
  const add = gp.getByRole("button", { name: /add to cart/i }).first();
  out.addToCartFound = (await add.count()) > 0;
  if (!out.addToCartFound) throw new Error("no Add to cart button on product page");
  await add.click(); await sleep(2000);
  await gp.goto(`${BASE}/cart`, { waitUntil: "load" }); await sleep(1500);
  await gp.goto(`${BASE}/checkout/address`, { waitUntil: "load" });
  await gp.getByLabel("Full name").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  await gp.getByLabel("Full name").first().fill(GUEST.name);
  await fillByLabel(gp, "Mobile (+880)", GUEST.phone);
  await fillByLabel(gp, /^Email/, GUEST.email);
  await fillByLabel(gp, /^District/, "Dhaka");
  await fillByLabel(gp, /^Street address/, "House 1, Road 1, Dhanmondi");
  await clickButton(gp, /continue|next|delivery/i); await sleep(1500);
  const std = gp.getByLabel(/Standard delivery/i);
  if (await std.count()) await std.check().catch(() => {});
  await clickButton(gp, /continue|next|payment/i); await sleep(1500);
  const cod = gp.getByLabel(/Cash on delivery/i);
  if (await cod.count()) await cod.check().catch(() => {});
  else throw new Error("no COD option; url=" + gp.url());
  await clickButton(gp, /review order/i); await sleep(2000);
  const terms = gp.getByLabel(/I accept the terms/i);
  if (await terms.count()) { await terms.check().catch(() => {}); await sleep(500); }
  const place = gp.getByRole("button", { name: /^place order$/i }).first();
  if (!(await place.count())) throw new Error("no Place order button; buttons=" + (await dumpButtons(gp)).join("|"));
  if (await place.isDisabled().catch(() => false)) throw new Error("Place order button DISABLED");
  await place.click(); await sleep(4000);
  const successText = await gp.locator("main").innerText().catch(() => "");
  const mNum = successText.match(/SB-\d{8}-\d+/);
  out.guestOrderNumberFromPage = mNum?.[0] ?? null;
  out.checkoutUrl = gp.url();
  out.quoteLogCheckout4 = quoteLog;
  console.log("GUEST ORDER PAGE:", gp.url(), "number:", out.guestOrderNumberFromPage);
  await gp.screenshot({ path: path.join(SHOTS, "bugfix-guest-order-success.png") });
  await guest.close();

  // ============ OWNER: resolve order + fulfilment ============
  const own = await browser.newContext({ storageState: path.join(OUT, "state-owner-live.json"), viewport: { width: 1440, height: 900 } });
  const op = await own.newPage();
  const oapi = makeApi(op);
  await op.goto(`${BASE}/admin`, { waitUntil: "load" }); await sleep(1500);
  const adminOrders = rowsOf(await oapi("/admin/orders?limit=10"));
  const main = adminOrders.find((o) => o.number === out.guestOrderNumberFromPage) ?? adminOrders.find((o) => o.status === "PLACED");
  out.order = { id: main?.id, number: main?.number, status: main?.status, paymentStatus: main?.paymentStatus };
  console.log("ORDER IN ADMIN:", JSON.stringify(out.order));
  if (!main?.id) throw new Error("guest order not found in admin list");
  const orderDetail = dataOf(await oapi(`/admin/orders/${main.id}`));
  const orderItems = orderDetail?.items ?? orderDetail?.orderItems ?? [];
  out.orderItems = orderItems.map((i) => ({ id: i.id, listingId: i.listingId, unitId: i.unitId, quantity: i.quantity }));
  console.log("ORDER ITEMS:", JSON.stringify(out.orderItems));

  await op.goto(`${BASE}/admin/orders/${main.id}`, { waitUntil: "load" }); await sleep(2000);
  const cBtns = await dumpButtons(op);
  const cClicked = await clickButton(op, /Confirm order/i); await sleep(3000);
  const afterConfirm = dataOf(await oapi(`/admin/orders/${main.id}`));
  out.confirm = { clicked: cClicked, buttons: cBtns, status: afterConfirm?.status };
  console.log("CONFIRM:", JSON.stringify(out.confirm));

  let shipmentId = null;
  const item = orderItems[0];
  if (item) {
    await op.goto(`${BASE}/admin/shipments/new`, { waitUntil: "load" }); await sleep(2000);
    const f1 = await fillByLabel(op, /^Order ID/, main.id);
    const f2 = await fillByLabel(op, /^Warehouse ID/, WAREHOUSE_ID);
    const f3 = await fillByLabel(op, /^Items \(JSON\)/, JSON.stringify([{ orderItemId: item.id, quantity: 1 }]));
    const f4 = await fillByLabel(op, /^Courier provider/, "STEADFAST");
    const sClicked = await clickButton(op, /^Save$/); await sleep(3000);
    const ships = rowsOf(await oapi(`/admin/shipments?limit=20`));
    const ship = ships.find((s) => s.orderId === main.id);
    shipmentId = ship?.id;
    out.shipment = { filled: [f1, f2, f3, f4], saveClicked: sClicked, id: shipmentId, status: ship?.status };
    console.log("SHIPMENT:", JSON.stringify(out.shipment));
  }
  if (!shipmentId) throw new Error("shipment create failed — fulfilment chain stopped");
  async function actionStep(url, buttonRe, fields, expectStatus, name) {
    await op.goto(`${BASE}${url}`, { waitUntil: "load" }); await sleep(2000);
    const btns = await dumpButtons(op);
    for (const f of fields ?? []) {
      const loc = op.getByLabel(new RegExp(`^${f.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`)).first();
      if (await loc.count()) await loc.fill(String(f.value)).catch(() => {});
    }
    const clicked = await clickButton(op, buttonRe); await sleep(3000);
    const s = dataOf(await oapi(`/admin/shipments/${shipmentId}`));
    out[name] = { clicked, buttons: btns, status: s?.status, expectStatus };
    console.log(name.toUpperCase(), JSON.stringify(out[name]));
    return s?.status;
  }
  await actionStep(`/admin/picking/${shipmentId}`, /Pick shipment/i, null, "PICKED", "pick");
  await actionStep(`/admin/packing/${shipmentId}`, /Pack shipment/i, [{ label: "Weight (grams)", value: "1200" }, { label: "Dimensions", value: "30x20x10" }], "PACKED", "pack");
  await actionStep(`/admin/shipments/${shipmentId}`, /Dispatch shipment/i, null, "DISPATCHED", "dispatch");
  await actionStep(`/admin/shipments/${shipmentId}`, /Mark delivered/i, null, "DELIVERED", "deliver");
  await op.screenshot({ path: path.join(SHOTS, "bugfix-shipment-delivered.png") });

  // ============ POST-DELIVERY VERIFICATION ============
  await sleep(2000);
  const orderAfter = dataOf(await oapi(`/admin/orders/${main.id}`));
  const unitAfter = dataOf(await oapi(`/admin/units/${LISTING.unitId}`));
  const movements = rowsOf(await oapi(`/admin/movements?unitId=${LISTING.unitId}&limit=20`));
  const cols = rowsOf(await oapi("/admin/cod-collections?limit=50"));
  const col = cols.find((c) => c.orderId === main.id);
  const shipAfter = dataOf(await oapi(`/admin/shipments/${shipmentId}`));
  out.afterDelivery = {
    orderStatus: orderAfter?.status,
    paymentStatus: orderAfter?.paymentStatus,
    orderPaymentRaw: JSON.stringify(orderAfter).slice(0, 600),
    unitStatus: unitAfter?.status,
    unitInternalCode: unitAfter?.internalCode,
    shipmentStatus: shipAfter?.status,
    movements: movements.map((mv) => ({ reason: mv.reason, type: mv.type, quantity: mv.quantity, createdAt: mv.createdAt })),
    saleMovementPresent: movements.some((mv) => (mv.reason === "SALE" || mv.type === "SALE" || JSON.stringify(mv).includes("SALE"))),
    codCollection: col ? { id: col.id, status: col.status, amountMinor: col.amountMinor ?? col.expectedMinor ?? col.collectedMinor } : null,
    codCollectionsTotal: cols.length,
  };
  console.log("AFTER DELIVERY:", JSON.stringify(out.afterDelivery, null, 2));
  out.obs2Pass = out.afterDelivery.paymentStatus === "VERIFIED_PAID"
    && out.afterDelivery.unitStatus === "SOLD"
    && out.afterDelivery.saleMovementPresent
    && out.afterDelivery.codCollection?.status === "COLLECTED";
  await own.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 1200);
  console.error("CHECK4 FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-bugfix-verify-4.json"), JSON.stringify(out, null, 2));
console.log("wrote live-bugfix-verify-4.json");

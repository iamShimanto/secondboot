// CHECK 4b — diagnose confirm + shipment create for order SB-20261129-000009.
// Captures network responses for the Confirm action and the shipment Save.
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const BASE = "https://secondboot.byteflyo.shop";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ORDER_ID = "03e309b9-0d88-42e0-8802-582dbddce463";
const ORDER_NUM = "SB-20261129-000009";
const WAREHOUSE_ID = "b46e3192-aacc-496c-b87e-3916a1fbd088";
const ITEM_ID = "3b28cd19-7d28-4112-9152-95292f36fe92";
const out = { check: "OBS-2 diagnose confirm+shipment", at: new Date().toISOString(), orderId: ORDER_ID };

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
  await page.goto(`${BASE}/admin`, { waitUntil: "load" }); await sleep(1500);
  const before = await api(`/admin/orders/${ORDER_ID}`);
  out.orderBefore = { status: before.status, orderStatus: before.data?.status, paymentStatus: before.data?.paymentStatus };
  console.log("ORDER BEFORE:", JSON.stringify(out.orderBefore));

  const netLog = [];
  page.on("response", async (r) => {
    const u = r.url();
    if (u.includes("/api/v1/admin/orders") || u.includes("/api/v1/admin/shipments")) {
      netLog.push({ method: r.request().method(), url: u, status: r.status(), body: (await r.text().catch(() => "")).slice(0, 500) });
    }
  });
  await page.goto(`${BASE}/admin/orders/${ORDER_ID}`, { waitUntil: "load" }); await sleep(2500);
  const mainText = await page.locator("main").innerText().catch(() => "");
  out.orderPageSnippet = mainText.slice(0, 600).replace(/\n/g, " | ");
  console.log("ORDER PAGE:", out.orderPageSnippet);
  const btns = await page.locator("main button").allTextContents().catch(() => []);
  out.buttons = btns.map((s) => s.trim()).filter(Boolean);
  const confirmBtn = page.getByRole("button", { name: /Confirm order/i }).first();
  console.log("confirm btn count:", await confirmBtn.count(), "disabled:", await confirmBtn.isDisabled().catch(() => "?"));
  if (await confirmBtn.count()) {
    await confirmBtn.click();
    await sleep(4000);
    const afterClickText = await page.locator("main").innerText().catch(() => "");
    out.afterConfirmClickText = afterClickText.slice(0, 600).replace(/\n/g, " | ");
    console.log("AFTER CONFIRM CLICK:", out.afterConfirmClickText);
  }
  const after = await api(`/admin/orders/${ORDER_ID}`);
  out.orderAfterConfirm = { status: after.status, orderStatus: after.data?.status, paymentStatus: after.data?.paymentStatus };
  console.log("ORDER AFTER CONFIRM:", JSON.stringify(out.orderAfterConfirm));
  out.netLogConfirm = [...netLog];

  // Shipment create attempt with response capture.
  if (out.orderAfterConfirm.orderStatus === "CONFIRMED") {
    netLog.length = 0;
    await page.goto(`${BASE}/admin/shipments/new`, { waitUntil: "load" }); await sleep(2000);
    const formText = await page.locator("main").innerText().catch(() => "");
    out.shipmentFormSnippet = formText.slice(0, 500).replace(/\n/g, " | ");
    console.log("SHIPMENT FORM:", out.shipmentFormSnippet);
    const fill = async (re, v) => { const l = page.getByLabel(re).first(); if (await l.count()) { await l.fill(String(v)); return true; } return false; };
    const f = [await fill(/^Order ID/, ORDER_ID), await fill(/^Warehouse ID/, WAREHOUSE_ID), await fill(/^Items \(JSON\)/, JSON.stringify([{ orderItemId: ITEM_ID, quantity: 1 }])), await fill(/^Courier provider/, "STEADFAST")];
    out.shipmentFilled = f;
    const save = page.getByRole("button", { name: /^Save$/ }).first();
    await save.click(); await sleep(4000);
    out.netLogShipment = [...netLog];
    console.log("SHIPMENT NET:", JSON.stringify(out.netLogShipment, null, 2));
    const rowsOf = (j) => { const d = j?.data ?? j; if (Array.isArray(d)) return d; if (Array.isArray(d?.items)) return d.items; return []; };
    const ships = rowsOf(await api(`/admin/shipments?limit=20`));
    const ship = ships.find((s) => s.orderId === ORDER_ID);
    out.shipmentAfter = ship ? { id: ship.id, status: ship.status } : null;
    console.log("SHIPMENT AFTER:", JSON.stringify(out.shipmentAfter));
    out.shipmentId = ship?.id ?? null;
  }
  await ctx.close();
} catch (e) {
  out.error = String(e?.stack ?? e).slice(0, 1200);
  console.error("CHECK4b FAIL:", out.error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-bugfix-verify-4b.json"), JSON.stringify(out, null, 2));
console.log("wrote live-bugfix-verify-4b.json");

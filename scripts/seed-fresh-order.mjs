/**
 * Mutation-audit C2 prep: place ONE fresh COD order as the seed buyer and
 * leave it PLACED (no cancel) so the mutation run has a shippable order.
 *
 * Why: in a fresh DB the seed order SB-20261128-900001 is PLACED but its
 * only item is already fully covered by the seed shipment (PENDING, qty 1),
 * so shipments/new can only SKIP and the pick/pack/dispatch/delivered
 * chain never runs. A fresh checkout order (newest first in the admin list)
 * is picked up by mutation-flows.mjs as the confirm/ship target.
 *
 * Writes .verify-manual/fresh-order.json { number, id, status }.
 * Run with backend + frontend up, AFTER scripts/customer-login.mjs.
 * Usage: node scripts/seed-fresh-order.mjs
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");

const BASE = "http://localhost:3210";
const API = "http://localhost:4001";
const OUT = path.join("/home/hatch/workspace/secondboot", ".verify-manual");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function custCookie() {
  const s = JSON.parse(fs.readFileSync(path.join(OUT, "state-customer.json"), "utf8"));
  return Object.fromEntries((s.cookies ?? []).map((c) => [c.name, c.value]));
}
async function api(pathname, opts = {}) {
  const jar = custCookie();
  const r = await fetch(API + pathname, {
    ...opts,
    headers: {
      cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; "),
      "content-type": "application/json",
      "x-csrf-token": jar.sb_csrf ?? "",
      ...(opts.headers ?? {}),
    },
  });
  const t = await r.text();
  let j;
  try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, body: j };
}
const dataOf = (res) => (res?.body && typeof res.body === "object" ? (res.body.data ?? res.body) : res?.body);

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({
  storageState: path.join(OUT, "state-customer.json"),
  viewport: { width: 1440, height: 900 },
});
const page = await ctx.newPage();
const pageText = async () => page.evaluate(() => document.body.innerText);

try {
  await page.goto(BASE + "/products/usb-c-cable-1m", { waitUntil: "load" });
  await sleep(1500);
  const add = page.getByRole("button", { name: /add to cart/i }).first();
  if (await add.count()) { await add.click(); await sleep(1500); }
  await page.goto(BASE + "/cart", { waitUntil: "load" });
  await sleep(1500);
  // Go straight to the address step: clicking "Proceed to checkout" then
  // relying on a fixed 2000ms sleep raced slow navigation (C2: the run
  // silently skipped every step and failed at "no enabled Place order").
  await page.goto(BASE + "/checkout/address", { waitUntil: "load" });
  await page.getByLabel("Full name").first().waitFor({ state: "visible", timeout: 15000 });
  await sleep(500);
  const nameField = page.getByLabel("Full name");
  if (await nameField.count()) {
    await nameField.fill("Crawl Test Customer");
    await page.getByLabel("Mobile (+880)").fill("+8801712345678");
    await page.getByLabel("Email").fill("seed-buyer@secondboot.test");
    await page.getByLabel("District").fill("Dhaka");
    await page.getByLabel("Street address").fill("House 1, Road 1, Dhanmondi");
    const next = page.getByRole("button", { name: /continue|next|delivery/i }).first();
    if (await next.count()) { await next.click(); await sleep(1500); }
  }
  const std = page.getByLabel(/Standard delivery/i);
  if (await std.count()) { await std.check().catch(() => {}); }
  const next2 = page.getByRole("button", { name: /continue|next|payment/i }).first();
  if (await next2.count()) { await next2.click(); await sleep(1500); }
  const cod = page.getByLabel(/Cash on delivery/i);
  if (await cod.count()) { await cod.check().catch(() => {}); }
  const next3 = page.getByRole("button", { name: /review order/i }).first();
  if (await next3.count()) { await next3.click(); await sleep(2000); }
  const terms = page.getByLabel(/I accept the terms/i);
  if (await terms.count()) { await terms.check().catch(() => {}); await sleep(500); }
  const place = page.getByRole("button", { name: /^place order$/i }).first();
  await place.waitFor({ state: "visible", timeout: 15000 });
  if (await place.isDisabled().catch(() => false)) {
    throw new Error("no enabled Place order button");
  }
  await place.click();
  await sleep(3000);
  const t = await pageText();
  const m = t.match(/SB-\d{8}-\d+/);
  const mine = await api("/api/v1/account/orders?limit=5");
  const orders = Array.isArray(dataOf(mine)) ? dataOf(mine) : [];
  const fresh = orders.find((o) => o?.number === (m?.[0] ?? "")) ?? orders[0];
  if (!fresh?.id || fresh.status !== "PLACED") {
    throw new Error(`fresh order not PLACED: number=${fresh?.number} status=${fresh?.status}`);
  }
  fs.writeFileSync(
    path.join(OUT, "fresh-order.json"),
    JSON.stringify({ number: fresh.number, id: fresh.id, status: fresh.status, at: new Date().toISOString() }, null, 2),
  );
  console.log(`fresh order: ${fresh.number} id=${fresh.id} status=${fresh.status}`);
} finally {
  await browser.close();
}

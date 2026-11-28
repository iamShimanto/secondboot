// Debug: signed-in COD checkout place-order, with network logging.
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
const BASE = "http://localhost:3210";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: "/home/hatch/workspace/secondboot/.verify-manual/state-customer.json" });
const page = await ctx.newPage();
page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE-ERR:", m.text().slice(0, 300)); });
page.on("pageerror", (e) => console.log("PAGEERROR:", String(e).slice(0, 300)));
page.on("response", async (r) => {
  if (r.url().includes("/checkout/orders") || r.url().includes("/checkout/quote")) {
    console.log("NET:", r.request().method(), r.url().replace("http://localhost:3210", ""), "->", r.status(), (await r.text().catch(() => "")).slice(0, 300));
  }
});
await page.goto(`${BASE}/products`, { waitUntil: "load" });
await page.waitForTimeout(1200);
await page.locator('main a[href^="/products/"]').first().click();
await page.waitForTimeout(1500);
const add = page.getByRole("button", { name: /add to cart/i }).first();
if (await add.count()) { await add.click(); await page.waitForTimeout(1200); }
await page.goto(`${BASE}/cart`, { waitUntil: "load" });
await page.waitForTimeout(1200);
const co = page.getByRole("button", { name: /checkout|proceed/i }).first();
if (await co.count()) await co.click(); else await page.goto(`${BASE}/checkout`, { waitUntil: "load" });
await page.waitForTimeout(1500);
console.log("step1 url:", page.url());
// address
if (await page.getByLabel("Full name").count()) {
  await page.getByLabel("Full name").fill("Crawl Test Customer");
  await page.getByLabel("Mobile (+880)").fill("+8801712345678");
  await page.getByLabel("Email").fill("crawl-customer-851596@example.com");
  await page.getByLabel("District").fill("Dhaka");
  await page.getByLabel("Street address").fill("House 1, Road 1, Dhanmondi");
  await page.getByRole("button", { name: /continue to delivery/i }).click();
  await page.waitForTimeout(1500);
}
console.log("step2 url:", page.url());
await page.getByRole("button", { name: /continue to payment/i }).click().catch(() => {});
await page.waitForTimeout(1500);
console.log("step3 url:", page.url());
const cod = page.getByLabel(/Cash on delivery/i);
if (await cod.count()) await cod.check().catch(() => {});
await page.getByRole("button", { name: /review order/i }).click().catch(() => {});
await page.waitForTimeout(2000);
console.log("step4 url:", page.url());
// accept terms + place order
const terms = page.getByLabel(/I accept the terms/i);
console.log("terms checkbox present:", await terms.count());
if (await terms.count()) { await terms.check(); await page.waitForTimeout(500); }
const place = page.getByRole("button", { name: /^place order$/i });
console.log("place button count:", await place.count(), "disabled:", await place.isDisabled().catch(() => "?"));
await place.click().catch((e) => console.log("place click failed:", String(e).slice(0, 200)));
await page.waitForTimeout(4000);
console.log("final url:", page.url());
console.log("body:", (await page.locator("main").innerText().catch(() => "")).slice(0, 400).replace(/\n/g, " | "));
await page.screenshot({ path: "/home/hatch/workspace/secondboot/.verify-manual/shots/debug-place-order.png" });
await browser.close();

// Fresh seed-buyer login for the account click-through: login -> save
// .verify-manual/state-customer.json. The seed buyer has no MFA.
// Usage: node scripts/customer-login.mjs
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const chromium = require("@playwright/test").chromium;
const BASE = "http://localhost:3210";
const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const CUSTOMER_EMAIL = "seed-buyer@secondboot.test";
const CUSTOMER_PASSWORD = "Customer123!Seed";

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto(`${BASE}/login`, { waitUntil: "load" });
await page.getByLabel("Email").fill(CUSTOMER_EMAIL);
await page.getByLabel("Password").fill(CUSTOMER_PASSWORD);
await page.getByRole("button", { name: /^sign in$|^log ?in$/i }).first().click();
await page.waitForTimeout(3000);
console.log("after login:", page.url());
const apiStatus = await page.evaluate(() => fetch("/api/v1/account/profile").then((r) => r.status).catch(() => 0));
console.log("in-page /account/profile status:", apiStatus);
if (apiStatus === 200) {
  await ctx.storageState({ path: path.join(OUT, "state-customer.json") });
  console.log("saved state-customer.json (VERIFIED)");
} else {
  console.log("NOT SAVING - customer session is not authenticated");
  process.exitCode = 1;
}
await browser.close();

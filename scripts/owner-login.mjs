// Fresh owner login for the crawl: login -> MFA challenge (TOTP from the
// enrolled factor via scripts/owner-totp.mjs) -> save .verify-manual/state-owner.json.
// The owner factor must already be enrolled+verified (manual-flows.mjs does that).
// Usage: node scripts/owner-login.mjs
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const chromium = require("@playwright/test").chromium;
const BASE = "http://localhost:3210";
const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const env = fs.readFileSync(path.join(ROOT, "backend/.env"), "utf8");
const OWNER_PASSWORD = (env.match(/^BOOTSTRAP_OWNER_PASSWORD=(.*)$/m) ?? [])[1]?.trim() ?? "Owner123!ChangeMe";
const OWNER_EMAIL = "owner@secondboot.test";

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto(`${BASE}/login`, { waitUntil: "load" });
await page.getByLabel("Email").fill(OWNER_EMAIL);
await page.getByLabel("Password").fill(OWNER_PASSWORD);
await page.getByRole("button", { name: /^sign in$|^log ?in$/i }).first().click();
try {
  await page.waitForURL(/mfa|account|admin/, { timeout: 30000 });
} catch { console.log("after login (timeout):", page.url()); }
console.log("after login:", page.url());
if (/mfa/.test(page.url())) {
  const code = execSync(`node ${ROOT}/scripts/owner-totp.mjs`, { encoding: "utf8" }).trim();
  await page.getByLabel("Authentication code").fill(code);
  await page.getByRole("button", { name: /^verify$/i }).first().click();
  await page.waitForURL(/account|admin/, { timeout: 30000 }).catch(() => {});
  console.log("after challenge:", page.url());
}
await page.goto(`${BASE}/admin`, { waitUntil: "load" });
await page.waitForTimeout(3000);
const text = await page.evaluate(() => document.body?.innerText ?? "");
console.log("admin real KPIs:", text.includes("Live figures from the admin API"));
console.log("admin staff gate shown:", text.includes("This area is for staff"));
const apiStatus = await page.evaluate(() => fetch("/api/v1/admin/models?page=1&limit=1").then((r) => r.status).catch(() => 0));
console.log("in-page /admin/models status:", apiStatus);
if (apiStatus === 200 && !text.includes("This area is for staff")) {
  await ctx.storageState({ path: path.join(OUT, "state-owner.json") });
  console.log("saved state-owner.json (VERIFIED)");
} else {
  console.log("NOT SAVING - session is not MFA-verified admin");
  process.exitCode = 1;
}
await browser.close();

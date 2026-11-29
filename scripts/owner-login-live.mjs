// LIVE owner login for the live crawl: login -> MFA challenge (TOTP from
// scripts/owner-totp-live.mjs) -> save .verify-manual/state-owner-live.json.
// Credentials come from /home/hatch/workspace/secondboot-credentials.md
// (chmod 600) and are NEVER printed.
// Usage: node scripts/owner-login-live.mjs
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const chromium = require("@playwright/test").chromium;
const BASE = "https://secondboot.byteflyo.shop";
const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");

const creds = fs.readFileSync("/home/hatch/workspace/secondboot-credentials.md", "utf8");
const OWNER_EMAIL = (creds.match(/^OWNER_EMAIL=(.*)$/m) ?? [])[1]?.trim() ?? "owner@secondboot.test";
const OWNER_PASSWORD = (creds.match(/^BOOTSTRAP_OWNER_PASSWORD=(.*)$/m) ?? [])[1]?.trim();
if (!OWNER_PASSWORD) { console.error("no owner password in credentials file"); process.exit(1); }

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto(`${BASE}/login`, { waitUntil: "load", timeout: 30000 });
await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(2000); // let React hydrate before filling (an early click no-ops)
await page.getByLabel("Email").fill(OWNER_EMAIL);
await page.getByLabel("Password").fill(OWNER_PASSWORD);
await page.getByRole("button", { name: /^sign in$|^log ?in$/i }).first().click();
try {
  await page.waitForURL(/mfa|account|admin/, { timeout: 45000 });
} catch {
  console.log("after login (still on login page):", page.url());
  console.log("page text:", (await page.evaluate(() => document.body?.innerText ?? "")).slice(0, 300).replace(/\s+/g, " "));
  // Hydration race: retry the submit once.
  await page.getByRole("button", { name: /^sign in$|^log ?in$/i }).first().click().catch(() => {});
  await page.waitForURL(/mfa|account|admin/, { timeout: 45000 }).catch(() => {});
}
console.log("after login:", page.url());
if (/mfa/.test(page.url())) {
  const code = execSync(`node ${ROOT}/scripts/owner-totp-live.mjs`, { encoding: "utf8" }).trim();
  await page.getByLabel("Authentication code").fill(code);
  await page.getByRole("button", { name: /^verify$/i }).first().click();
  await page.waitForURL(/account|admin/, { timeout: 30000 }).catch(() => {});
  console.log("after challenge:", page.url());
}
await page.goto(`${BASE}/admin`, { waitUntil: "load", timeout: 30000 });
await page.waitForTimeout(3000);
const text = await page.evaluate(() => document.body?.innerText ?? "");
console.log("admin real KPIs:", text.includes("Live figures from the admin API"));
console.log("admin staff gate shown:", text.includes("This area is for staff"));
const apiStatus = await page.evaluate(() => fetch("/api/v1/admin/models?page=1&limit=1").then((r) => r.status).catch(() => 0));
console.log("in-page /admin/models status:", apiStatus);
if (apiStatus === 200 && !text.includes("This area is for staff")) {
  await ctx.storageState({ path: path.join(OUT, "state-owner-live.json") });
  console.log("saved state-owner-live.json (VERIFIED)");
} else {
  console.log("NOT SAVING - session is not MFA-verified admin");
  process.exitCode = 1;
}
await browser.close();

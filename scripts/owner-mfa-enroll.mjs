// Re-enrol the owner's MFA authenticator after a DB re-seed (the seed creates
// the owner without a verified factor, so owner-login.mjs fails with
// "no verified MFA factor"). Mirrors the enrolment steps in manual-flows.mjs:
// login -> /account/security -> Enrol authenticator -> confirm with a TOTP
// code from the shown secret -> re-login through the MFA challenge -> save
// the verified owner storage state for the crawl drivers.
// Usage: node scripts/owner-mfa-enroll.mjs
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
const OWNER_PASSWORD = env.match(/^BOOTSTRAP_OWNER_PASSWORD=(.*)$/m)?.[1]?.trim() ?? env.match(/^OWNER_PASSWORD=(.*)$/m)?.[1]?.trim() ?? "";
const OWNER_EMAIL = "owner@secondboot.test";

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await page.goto(`${BASE}/login`, { waitUntil: "load" });
await page.getByLabel("Email").fill(OWNER_EMAIL);
await page.getByLabel("Password").fill(OWNER_PASSWORD);
await page.getByRole("button", { name: /^sign in$|^log ?in$/i }).first().click();
await sleep(2500);
console.log("after login:", page.url());

await page.goto(`${BASE}/account/security`, { waitUntil: "load" });
// C2 fix: the Enrol button renders only after the security-state fetch,
// so a fixed 1500ms sleep missed it and enrolment silently no-op'd.
// Wait for the button (or the Setup text of an existing unverified factor).
const enrolBtn = page.getByRole("button", { name: /enrol authenticator/i }).first();
await enrolBtn.waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
await page.locator("text=Setup:").first().waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
let secret = "";
if (await enrolBtn.count()) {
  await enrolBtn.click();
  await page.locator("text=Setup:").first().waitFor({ state: "visible", timeout: 15000 });
  const setupText = await page.locator("text=Setup:").first().innerText().catch(() => "");
  // C2 fix: the Setup line reads "Setup: <BASE32>" — there is no "Secret:"
  // line, so the old /secret/i line-parse never matched and enrolment
  // silently no-op'd. Pull the base32 token straight off the Setup line.
  secret = (setupText.match(/Setup:\s*([A-Z2-7]{16,})/)?.[1] ?? "").trim();
} else {
  const setupText = await page.locator("text=Setup:").first().innerText().catch(() => "");
  // C2 fix: the Setup line reads "Setup: <BASE32>" — there is no "Secret:"
  // line, so the old /secret/i line-parse never matched.
  secret = (setupText.match(/Setup:\s*([A-Z2-7]{16,})/)?.[1] ?? "").trim();
}
console.log("secret found:", !!secret);
if (!secret) {
  console.log("no secret shown — MFA may already be verified; trying a plain login instead");
} else {
  const code = execSync(`node ${ROOT}/scripts/totp.mjs ${JSON.stringify(secret)}`, { encoding: "utf8" }).trim();
  await page.getByLabel("6-digit code").fill(code);
  await page.getByRole("button", { name: /confirm mfa/i }).first().click();
  await sleep(2000);
  console.log("after confirm:", page.url());
  // Re-login now that MFA is enrolled (challenge flow, same secret).
  await page.goto(`${BASE}/login`, { waitUntil: "load" });
  await page.getByLabel("Email").fill(OWNER_EMAIL);
  await page.getByLabel("Password").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: /^sign in$|^log ?in$/i }).first().click();
  await sleep(2000);
  if (/mfa/.test(page.url())) {
    const code2 = execSync(`node ${ROOT}/scripts/totp.mjs ${JSON.stringify(secret)}`, { encoding: "utf8" }).trim();
    await page.getByLabel("Authentication code").fill(code2);
    await page.getByRole("button", { name: /^verify$/i }).first().click();
    await sleep(2000);
  }
  console.log("after re-login:", page.url());
}
await page.goto(`${BASE}/admin`, { waitUntil: "load" });
await sleep(3000);
const text = await page.evaluate(() => document.body?.innerText ?? "");
const apiStatus = await page.evaluate(() => fetch("/api/v1/admin/models?page=1&limit=1").then((r) => r.status).catch(() => 0));
console.log("admin real KPIs:", text.includes("Live figures from the admin API"));
console.log("staff gate shown:", text.includes("This area is for staff"));
console.log("in-page /admin/models status:", apiStatus);
if (apiStatus === 200 && !text.includes("This area is for staff")) {
  await ctx.storageState({ path: path.join(OUT, "state-owner.json") });
  console.log("saved state-owner.json (VERIFIED)");
} else {
  console.log("NOT SAVING - session is not MFA-verified admin");
  process.exitCode = 1;
}
await browser.close();

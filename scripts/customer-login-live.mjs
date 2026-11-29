// LIVE crawl-customer session: register a throwaway crawl customer on the
// LIVE site (if not already registered) and save its logged-in Playwright
// state to .verify-manual/state-customer-live.json. The account is used ONLY
// to render /account/* and /checkout/* pages — no listings or orders are
// created by this script. Local e-mail verification is not required: login
// works while unverified (same as the local crawl customer).
// Usage: node scripts/customer-login-live.mjs
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const chromium = require("@playwright/test").chromium;
const BASE = "https://secondboot.byteflyo.shop";
const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");

const EMAIL = "crawl-customer-live@example.com";
const PASSWORD = "CrawlLive123!";
const FULLNAME = "Live Crawl Customer";

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();

async function tryLogin() {
  await page.goto(`${BASE}/login`, { waitUntil: "load", timeout: 30000 });
  await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(2000); // let React hydrate before filling
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /^sign in$|^log ?in$/i }).first().click();
  await page.waitForURL(/account|mfa|login/, { timeout: 30000 }).catch(() => {});
  if (/login/.test(page.url())) {
    console.log("login still on /login, page text:", (await page.evaluate(() => document.body?.innerText ?? "")).slice(0, 300).replace(/\s+/g, " "));
    await page.getByRole("button", { name: /^sign in$|^log ?in$/i }).first().click().catch(() => {});
    await page.waitForURL(/account|mfa/, { timeout: 30000 }).catch(() => {});
  }
  return page.url();
}

let url = await tryLogin();
console.log("login attempt landed:", url);
if (/login/.test(url)) {
  // Not registered yet (or wrong password) — register, then log in.
  console.log("registering crawl customer…");
  await page.goto(`${BASE}/register`, { waitUntil: "load", timeout: 30000 });
  await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(2000);
  await page.getByLabel("Full name").fill(FULLNAME);
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Mobile (+880)").fill("+8801712345678");
  await page.getByLabel("Password").fill(PASSWORD);
  const consent = page.getByLabel(/I accept the terms/i);
  if (await consent.count()) await consent.check().catch(() => {});
  await page.getByRole("button", { name: /create account|register|sign up/i }).first().click();
  await page.waitForURL(/verify|account|login/, { timeout: 30000 }).catch(() => {});
  console.log("after register:", page.url());
  url = await tryLogin();
  console.log("login after register landed:", url);
}
const me = await page.evaluate(() =>
  fetch("/api/v1/auth/me").then(async (r) => ({ status: r.status, body: await r.text().then((t) => t.slice(0, 200)).catch(() => "") })).catch(() => ({ status: 0, body: "" })),
);
console.log("GET /auth/me:", me.status, me.body.slice(0, 120));
if (me.status === 200) {
  await ctx.storageState({ path: path.join(OUT, "state-customer-live.json") });
  console.log("saved state-customer-live.json");
} else {
  console.log("NOT SAVING - customer session not authenticated");
  process.exitCode = 1;
}
await browser.close();

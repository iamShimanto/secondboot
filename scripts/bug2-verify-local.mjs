/**
 * BUG-2 DOM verification: enrol a throwaway TOTP factor for the LOCAL seed
 * owner (local DB only), complete MFA, then read the Status select on the
 * PUBLISHED seed listing's edit page. No save is attempted. The TOTP secret
 * stays inside this process and is never printed.
 * Run: node scripts/bug2-verify-local.mjs
 */
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
import crypto from "node:crypto";

const BASE = "http://localhost:3000";
const LISTING = "6ec4b53d-2184-4915-b76e-b97a9f33a5d2"; // seed Samsung A54, PUBLISHED

function base32Decode(s) {
  const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, val = 0; const out = [];
  for (const c of s.replace(/=+$/, "").toUpperCase()) {
    val = (val << 5) | alpha.indexOf(c); bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
function totp(secret) {
  const counter = Math.floor(Date.now() / 1000 / 30);
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  const code = ((h[o] & 0x7f) << 24 | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6;
  return String(code).padStart(6, "0");
}

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 90000 });
await page.getByLabel("Email").fill("owner@secondboot.test");
await page.getByLabel("Password").fill("Owner123!ChangeMe");
await page.getByRole("button", { name: "Sign in" }).click();
await page.waitForTimeout(2500);
console.log("after login URL:", page.url());

// Enrol + confirm a TOTP factor using the MFA-pending session.
const secret = await page.evaluate(async () => {
  const csrf = (document.cookie.match(/(?:^|; )sb_csrf=([^;]+)/) || [])[1] || "";
  const r = await fetch("/api/v1/auth/mfa/enroll", { method: "POST", headers: { "Content-Type": "application/json", "x-csrf-token": csrf } });
  const j = await r.json();
  if (!r.ok) throw new Error("enroll failed: " + JSON.stringify(j).slice(0, 200));
  return j.data.secret;
});
console.log("enrolled factor (secret not printed)");
const code1 = totp(secret);
const confirmed = await page.evaluate(async (code) => {
  const csrf = (document.cookie.match(/(?:^|; )sb_csrf=([^;]+)/) || [])[1] || "";
  const r = await fetch("/api/v1/auth/mfa/confirm", { method: "POST", headers: { "Content-Type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ code }) });
  return { status: r.status, body: (await r.text()).slice(0, 120) };
}, code1);
console.log("confirm:", confirmed.status);
const code2 = totp(secret);
await page.goto(`${BASE}/mfa`, { waitUntil: "networkidle", timeout: 90000 });
await page.getByLabel("Authentication code").fill(code2);
await page.getByRole("button", { name: "Verify" }).click();
await page.waitForTimeout(3000);
console.log("after MFA verify URL:", page.url());

await page.goto(`${BASE}/admin/listings/${LISTING}/edit`, { waitUntil: "networkidle", timeout: 90000 });
await page.waitForTimeout(4000);
console.log("EDIT URL:", page.url());
const sel = await page.evaluate(() => {
  const s = [...document.querySelectorAll("select")].find((x) => [...x.options].some((o) => o.value === "DRAFT"));
  if (!s) return null;
  return { value: s.value, options: [...s.options].map((o) => o.value) };
});
console.log("BUG-2 select:", JSON.stringify(sel));
const title = await page.evaluate(() => document.querySelector("h1")?.textContent ?? "");
console.log("H1:", title);
console.log(sel && sel.value === "PUBLISHED" && sel.options.includes("PUBLISHED") && sel.options.includes("UNPUBLISHED") && !sel.options.includes("ARCHIVED") ? "BUG-2 PASS" : "BUG-2 FAIL");
await browser.close();

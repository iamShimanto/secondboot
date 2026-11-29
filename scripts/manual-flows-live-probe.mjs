/**
 * SecondBoot LIVE manual probe — Stage A.
 * Base: https://secondboot.byteflyo.shop (live only; no local servers/DB).
 * Owner password + TOTP secret are read from ~/workspace/secondboot-credentials.md
 * in-process and NEVER logged.
 * Writes: .verify-manual/live-probe-2026-11-29.json, live-state-owner.json,
 *          live-state-customer.json, live-ids.json
 * Usage: node scripts/manual-flows-live-probe.mjs
 */
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
fs.mkdirSync(path.join(OUT, "shots"), { recursive: true });
const BASE = "https://secondboot.byteflyo.shop";
const TS = Date.now().toString();
const STAMP = TS.slice(-8);

const creds = fs.readFileSync("/home/hatch/workspace/secondboot-credentials.md", "utf8");
const OWNER_EMAIL = (creds.match(/^OWNER_EMAIL=(.*)$/m) ?? [])[1]?.trim();
const OWNER_PASSWORD = (creds.match(/^BOOTSTRAP_OWNER_PASSWORD=(.*)$/m) ?? [])[1]?.trim();
const TOTP_SECRET = (creds.match(/^TOTP_SECRET=(.*)$/m) ?? [])[1]?.trim();
if (!OWNER_EMAIL || !OWNER_PASSWORD || !TOTP_SECRET) { console.error("credentials missing"); process.exit(1); }
const { generate } = require("/home/hatch/workspace/secondboot/backend/node_modules/otplib");

const CUSTOMER = {
  name: "Live Test Customer",
  email: `livetest+${STAMP}@secondboot.test`,
  phone: `+88017${STAMP.slice(0, 6)}12`,
  password: "LiveTest123!",
};
const results = [];
function rec(name, ok, detail = "") {
  results.push({ name, ok, detail, at: new Date().toISOString() });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${detail}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(page, name) {
  const p = path.join(OUT, "shots", `live-${name}.png`);
  await page.screenshot({ path: p }).catch(() => {});
  return `shots/live-${name}.png`;
}

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
const ids = { customerEmail: CUSTOMER.email };
try {
  // ---------- 0. Home: console errors + localhost leak ----------
  const ctx0 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p0 = await ctx0.newPage();
  const homeErrs = [];
  p0.on("pageerror", (e) => homeErrs.push(String(e).slice(0, 200)));
  p0.on("console", (m) => { if (m.type() === "error") homeErrs.push(m.text().slice(0, 200)); });
  await p0.goto(`${BASE}/`, { waitUntil: "load" });
  await sleep(2000);
  const homeHtml = await p0.content();
  rec("home-no-localhost", !/localhost|127\.0\.0\.1|:\d{4}/.test(homeHtml.replace(/_next\/static/g, "")), `localhostMatches=${(homeHtml.match(/localhost/g) || []).length}`);
  rec("home-no-console-errors", homeErrs.length === 0, `errors=${homeErrs.length} ${homeErrs.slice(0, 2).join(" | ")}`);
  rec("home-renders", (await p0.locator("main").innerText()).includes("Your next device starts here"), `url=${p0.url()}`);
  await shot(p0, "home");
  await ctx0.close();

  // ---------- 1. Customer register + login ----------
  const cust = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const cp = await cust.newPage();
  const custErrs = [];
  cp.on("pageerror", (e) => custErrs.push(String(e).slice(0, 200)));
  cp.on("console", (m) => { if (m.type() === "error") custErrs.push(m.text().slice(0, 200)); });
  await cp.goto(`${BASE}/register`, { waitUntil: "load" });
  await sleep(1200);
  await cp.getByLabel("Full name").fill(CUSTOMER.name);
  await cp.getByLabel("Email").fill(CUSTOMER.email);
  await cp.getByLabel("Mobile (+880)").fill(CUSTOMER.phone);
  await cp.getByLabel("Password").fill(CUSTOMER.password);
  await cp.getByLabel("I accept the terms of sale and privacy policy.").check();
  await cp.getByRole("button", { name: /create account|register|sign up/i }).click();
  await sleep(3000);
  rec("live-customer-register", /account|verify-email/.test(cp.url()), `url=${cp.url()} errors=${custErrs.length}`);
  await shot(cp, "register");
  await cp.goto(`${BASE}/login`, { waitUntil: "load" });
  await sleep(1000);
  if (await cp.getByLabel("Email").count()) {
    await cp.getByLabel("Email").fill(CUSTOMER.email);
    await cp.getByLabel("Password").fill(CUSTOMER.password);
    await cp.getByRole("button", { name: /^sign in$|^log ?in$/i }).first().click();
    await sleep(3000);
  }
  rec("live-customer-login", /account/.test(cp.url()), `url=${cp.url()}`);
  await shot(cp, "account");
  await cust.storageState({ path: path.join(OUT, "live-state-customer.json") });

  // browse + search (no listings yet — search page must still render)
  await cp.goto(`${BASE}/search?q=A54`, { waitUntil: "load" });
  await sleep(1500);
  const searchText = await cp.locator("main").innerText().catch(() => "");
  rec("live-search-renders", searchText.length > 10, `url=${cp.url()} :: ${searchText.slice(0, 100).replace(/\n/g, " | ")}`);
  rec("live-customer-no-console-errors", custErrs.length === 0, `errors=${custErrs.length} ${custErrs.slice(0, 2).join(" | ")}`);
  await cust.close();

  // ---------- 2. Owner login + MFA ----------
  const own = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const op = await own.newPage();
  const ownErrs = [];
  op.on("pageerror", (e) => ownErrs.push(String(e).slice(0, 200)));
  op.on("console", (m) => { if (m.type() === "error") ownErrs.push(m.text().slice(0, 200)); });
  await op.goto(`${BASE}/login`, { waitUntil: "load" });
  await op.getByLabel("Email").fill(OWNER_EMAIL);
  await op.getByLabel("Password").fill(OWNER_PASSWORD);
  await op.getByRole("button", { name: /^sign in$|^log ?in$/i }).first().click();
  await sleep(3000);
  rec("live-owner-password-login", /mfa|account|admin/.test(op.url()), `url=${op.url()}`);
  if (/mfa/.test(op.url())) {
    const code = await generate({ secret: TOTP_SECRET });
    await op.getByLabel("Authentication code").fill(code);
    await op.getByRole("button", { name: /^verify$/i }).first().click();
    await sleep(3000);
    rec("live-owner-mfa-challenge", /account|admin/.test(op.url()), `url=${op.url()}`);
  } else {
    rec("live-owner-mfa-challenge", false, "no MFA challenge shown after password login — MFA may not be enforced on live");
  }
  await op.goto(`${BASE}/admin`, { waitUntil: "load" });
  await op.locator("text=Live figures from the admin API").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  const adminFull = await op.locator("main").innerText().catch(() => "");
  const adminReal = adminFull.includes("Live figures from the admin API") && !adminFull.includes("This area is for staff");
  const kpiNums = adminFull.match(/\d[\d,]*/g)?.slice(0, 12) ?? [];
  rec("live-admin-dashboard-kpis", /admin/.test(op.url()) && adminReal, `url=${op.url()} realKpis=${adminReal} nums=[${kpiNums.join(",")}]`);
  await shot(op, "admin-dashboard");
  // in-page API probe (owner session) — resolve deploy-test masters
  async function api(path, method = "GET", body) {
    return await op.evaluate(async ({ path, method, body }) => {
      let csrf = "";
      try { csrf = (document.cookie.match(/(?:^|; )sb_csrf=([^;]+)/) || [])[1] || ""; } catch {}
      const r = await fetch(`/api/v1${path}`, { method, headers: { "Content-Type": "application/json", ...(csrf ? { "x-csrf-token": csrf } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const t = await r.text();
      let j; try { j = JSON.parse(t); } catch { j = { raw: t }; }
      return { status: r.status, ...j };
    }, { path, method, body });
  }
  const modelsStatus = await op.evaluate(() => fetch("/api/v1/admin/models?page=1&limit=1").then((r) => r.status).catch(() => 0));
  rec("live-admin-api-200", modelsStatus === 200, `GET /admin/models -> ${modelsStatus}`);
  const cat = await api("/admin/categories?search=deploy-test&limit=10");
  const catItem = (Array.isArray(cat?.data) ? cat.data : cat?.data?.items ?? []).find((c) => (c.slug || c.name || "").toLowerCase().includes("deploy"));
  if (catItem) { ids.categoryId = catItem.id; ids.categorySlug = catItem.slug; ids.categoryName = catItem.name; }
  rec("live-resolve-category-deploy-test", !!catItem, `status=${cat.status} item=${catItem ? `${catItem.name} (${catItem.slug})` : JSON.stringify(cat).slice(0, 200)}`);
  const brands = await api("/admin/brands?limit=50");
  const brandList = Array.isArray(brands?.data) ? brands.data : brands?.data?.items ?? [];
  ids.brands = brandList.map((b) => ({ id: b.id, name: b.name, slug: b.slug }));
  rec("live-resolve-brands", brandList.length > 0, `count=${brandList.length} names=${brandList.map((b) => b.name).join(",")}`);
  const models = await api("/admin/models?limit=50");
  const modelList = Array.isArray(models?.data) ? models.data : models?.data?.items ?? [];
  ids.models = modelList.map((m) => ({ id: m.id, name: m.name, slug: m.slug, brandId: m.brandId }));
  rec("live-resolve-models", modelList.length > 0, `count=${modelList.length} names=${modelList.map((m) => m.name).join(",")}`);
  const variants = await api("/admin/variants?search=DEPLOY-A54-8-128&limit=10");
  const varList = Array.isArray(variants?.data) ? variants.data : variants?.data?.items ?? [];
  const variant = varList.find((v) => (v.sku || "").includes("DEPLOY-A54-8-128"));
  if (variant) { ids.variantId = variant.id; ids.variantSku = variant.sku; }
  rec("live-resolve-variant-DEPLOY-A54-8-128", !!variant, `status=${variants.status} found=${varList.length} skus=${varList.map((v) => v.sku).join(",")}`);
  const conds = await api("/admin/conditions?limit=50");
  const condList = Array.isArray(conds?.data) ? conds.data : conds?.data?.items ?? [];
  const cond = condList.find((c) => (c.slug || c.name || "").toLowerCase().includes("deploy-like-new"));
  if (cond) { ids.conditionId = cond.id; ids.conditionName = cond.name; }
  rec("live-resolve-condition-deploy-like-new", !!cond, `count=${condList.length} names=${condList.map((c) => c.name ?? c.slug).join(",")}`);
  const whs = await api("/admin/warehouses?limit=50");
  const whList = Array.isArray(whs?.data) ? whs.data : whs?.data?.items ?? [];
  const wh = whList.find((w) => (w.code || w.name || "").includes("WH-DEPLOY-01"));
  if (wh) { ids.warehouseId = wh.id; ids.warehouseCode = wh.code; }
  rec("live-resolve-warehouse-WH-DEPLOY-01", !!wh, `count=${whList.length} codes=${whList.map((w) => w.code ?? w.name).join(",")}`);
  const units = await api("/admin/inventory/units?search=UNIT-DEPLOY-A54-001&limit=10");
  const unitList = Array.isArray(units?.data) ? units.data : units?.data?.items ?? [];
  const unit = unitList.find((u) => (u.serial || u.code || u.barcode || "").includes("UNIT-DEPLOY-A54-001"));
  if (unit) { ids.unitId = unit.id; ids.unitSerial = unit.serial ?? unit.code; ids.unitStatus = unit.status; }
  rec("live-resolve-unit-UNIT-DEPLOY-A54-001", !!unit, `status=${units.status} found=${unitList.length} ${unit ? `status=${unit.status}` : JSON.stringify(units).slice(0, 300)}`);
  const cms = await api("/admin/cms/pages?limit=50");
  const cmsList = Array.isArray(cms?.data) ? cms.data : cms?.data?.items ?? [];
  ids.cmsPages = cmsList.map((p) => ({ id: p.id, slug: p.slug, title: p.title }));
  rec("live-resolve-cms-pages", cmsList.length > 0, `count=${cmsList.length} slugs=${cmsList.map((p) => p.slug).join(",")}`);
  rec("live-owner-no-console-errors", ownErrs.length === 0, `errors=${ownErrs.length} ${ownErrs.slice(0, 2).join(" | ")}`);

  // dump listing-new form labels for Stage B
  await op.goto(`${BASE}/admin/listings/new`, { waitUntil: "load" });
  await sleep(2500);
  const newText = await op.locator("main").innerText().catch(() => "");
  const labels = await op.locator("main label").allTextContents().catch(() => []);
  ids.listingNewLabels = labels;
  ids.listingNewPreview = newText.slice(0, 600);
  rec("live-listing-new-renders", newText.length > 50, `labels=[${labels.slice(0, 20).join(" | ")}]`);
  await shot(op, "listing-new");
  await own.storageState({ path: path.join(OUT, "live-state-owner.json") });
  await own.close();
} catch (e) {
  rec("probe-fatal", false, String(e && e.stack ? e.stack : e).slice(0, 600));
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, "live-ids.json"), JSON.stringify(ids, null, 2));
fs.writeFileSync(path.join(OUT, "live-probe-2026-11-29.json"), JSON.stringify(results, null, 2));
const passed = results.filter((f) => f.ok).length;
console.log(`\nPROBE: ${passed}/${results.length} passed`);
console.log("IDS:", JSON.stringify(ids, null, 2));

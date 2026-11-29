// LIVE crawl of all SecondBoot routes against https://secondboot.byteflyo.shop.
// Adapted from scripts/manual-crawl.mjs (local dev). Differences:
// - BASE is the live origin; resolved ids come from .verify-manual/resolved-live.json
// - state files are *-live.json; output is results-live-2026-11-29.jsonl
// - pacing between routes (PACE_MS, default 2500) + one 90s-backoff retry per
//   route that hits a 429 (live rate limiter: 600 req/15min per IP)
// - no per-page backend wait loop (live backend is remote; one pre-flight
//   check at start instead). A dead live backend aborts the run.
// Usage:
//   node scripts/manual-crawl-live.mjs --start 0 --end 60            (desktop)
//   node scripts/manual-crawl-live.mjs --mobile --indices 0,1,2,...  (mobile rich pages)
//   node scripts/manual-crawl-live.mjs --only /admin/products        (single route)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
const BASE = "https://secondboot.byteflyo.shop";
const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const RESULTS = path.join(OUT, "results-live-2026-11-29.jsonl");
const SHOTS = path.join(OUT, "shots-live");
fs.mkdirSync(SHOTS, { recursive: true });
const PACE_MS = Number(process.env.PACE_MS ?? "2500");
const RETRY_WAIT_MS = 90000;

const args = process.argv.slice(2);
const getArg = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const START = Number(getArg("--start", "0"));
const END = Number(getArg("--end", "376"));
const INDICES = getArg("--indices", "");
const MOBILE = args.includes("--mobile");
const ONLY = getArg("--only", null);

const inv = JSON.parse(fs.readFileSync(path.join(ROOT, "frontend/route-inventory.json"), "utf8"));
const resolved = JSON.parse(fs.readFileSync(path.join(OUT, "resolved-live.json"), "utf8")).resolved;
const allRoutes = [{ route: "/", file: "src/app/page.tsx", kind: "hand-written", api: "—" }, ...inv];

function concreteUrl(template) {
  if (!template.includes("[")) return template;
  const id = resolved[template];
  if (!id) return null;
  return template.replace("[...slug]", id).replace("[slug]", id).replace("[id]", id).replace("[provider]", id);
}
function contextFor(route) {
  if (route.startsWith("/admin")) return "owner";
  if (route.startsWith("/account") || route.startsWith("/checkout")) return "customer";
  return "public";
}
function stateFile(ctx, route) {
  return ctx === "owner" ? path.join(OUT, "state-owner-live.json")
    : ctx === "customer" ? path.join(OUT, "state-customer-live.json") : null;
}

const ERROR_RE = /could not be loaded|service is unavailable|something went wrong|error loading|failed to load|page not found|not found\b/i;
const EMPTY_RE = /no .* yet|nothing here|no results|no records|empty/i;

async function crawlOne(browser, entry, index) {
  const { route } = entry;
  const url = concreteUrl(route);
  const viewport = MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const rec = {
    index, route, viewport: MOBILE ? "mobile" : "desktop",
    url: url ? `${BASE}${url}` : null, status: null, rendered: false,
    bodyLen: 0, bodyStart: "", consoleErrors: [], failedRequests: [],
    overflow: false, errorState: false, emptyState: false,
    clicked: null, verdict: "pass", notes: [],
  };
  if (url === null) {
    rec.verdict = "unresolvable-id";
    rec.notes.push("no live record for the dynamic segment");
    return rec;
  }
  const ctxName = contextFor(route);
  const ctx = await browser.newContext({ viewport, storageState: stateFile(ctxName, route) ?? undefined });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const failedRequests = [];
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${String(e).slice(0, 200)}`));
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(`console: ${m.text().slice(0, 200)}`); });
  page.on("response", (r) => {
    if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url().replace(BASE, "")}`.slice(0, 220));
  });
  let resp = null;
  try {
    resp = await page.goto(rec.url, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
    let lastLen = -1;
    let stable = 0;
    for (let i = 0; i < 24; i++) {
      const len = await page.evaluate(() => (document.body?.innerText ?? "").length).catch(() => 0);
      if (len === lastLen) { stable++; if (stable >= 3) break; } else { stable = 0; lastLen = len; }
      await page.waitForTimeout(500);
    }
  } catch (e) {
    rec.notes.push(`goto failed: ${String(e).slice(0, 120)}`);
  }
  rec.status = resp ? resp.status() : null;
  const bodyText = await page.evaluate(() => document.body?.innerText ?? "").catch(() => "");
  rec.bodyLen = bodyText.length;
  rec.bodyStart = bodyText.slice(0, 220).replace(/\s+/g, " ");
  rec.rendered = rec.bodyLen > 120;
  const isPublic = ctxName === "public";
  rec.consoleErrors = consoleErrors.filter((e) => !(isPublic && /401/.test(e)));
  rec.ignored401me = isPublic && failedRequests.some((u) => u.startsWith("401 /api/v1/auth/me"));
  rec.failedRequests = failedRequests.filter((u) => u.includes("/api/") && !(isPublic && u.startsWith("401 /api/v1/auth/me")));
  rec.overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1).catch(() => false);
  rec.errorState = ERROR_RE.test(bodyText);
  rec.emptyState = EMPTY_RE.test(bodyText);
  if (rec.status !== null && rec.status >= 400) rec.notes.push(`HTTP ${rec.status}`);
  if (!rec.rendered) rec.notes.push("blank/short body");
  if (rec.consoleErrors.length) rec.notes.push(`${rec.consoleErrors.length} console error(s)`);
  if (rec.failedRequests.length) rec.notes.push(`${rec.failedRequests.length} failed API request(s)`);
  if (rec.overflow) rec.notes.push("horizontal overflow");
  if (rec.errorState) rec.notes.push("error-state text on page");
  if (rec.emptyState) rec.notes.push("empty-state text on page");

  if (!route.includes("[") && rec.rendered) {
    try {
      const link = page.locator("main a[href^='/admin/'], main a[href^='/products/'], main a[href^='/account/'], main a[href^='/orders/']").first();
      if (await link.count()) {
        const href = await link.getAttribute("href");
        await link.click({ timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(1500);
        const landed = page.url().replace(BASE, "");
        const landedText = await page.evaluate(() => document.body?.innerText ?? "").catch(() => "");
        rec.clicked = { href, landed, landedStatus: landedText.length > 120 ? "rendered" : "short/blank" };
        if (landedText.length <= 120) rec.notes.push(`click-through ${href} -> ${landed} rendered short/blank`);
      }
    } catch { /* link click is best-effort */ }
  }

  const fail = (rec.status !== null && rec.status >= 400) || !rec.rendered ||
    rec.consoleErrors.some((e) => e.startsWith("pageerror")) ||
    rec.failedRequests.length > 0 || rec.errorState;
  rec.verdict = fail ? "fail" : (rec.emptyState ? "pass-empty" : "pass");
  if (rec.verdict === "fail") {
    const shot = path.join(SHOTS, `crawl-live-${MOBILE ? "m" : "d"}-${String(index).padStart(3, "0")}.png`);
    await page.screenshot({ path: shot }).catch(() => {});
    rec.shot = shot;
  }
  await ctx.close();
  return rec;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The shared VM's disk quota (EDQUOT, errno -122) intermittently rejects
// writes; an uncaught append killed two crawl slices mid-run. Retry the
// append instead of dying: wait up to 5 min for space to free up.
function appendResult(line) {
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      fs.appendFileSync(RESULTS, line);
      return;
    } catch (e) {
      const quota = e && (e.code === "EDQUOT" || e.errno === -122 || e.code === "ENOSPC");
      console.error(`append failed (attempt ${attempt + 1}/10): ${e.code ?? e.message} — ${quota ? "waiting 30s for disk space" : "giving up"}`);
      if (!quota || attempt === 9) throw e;
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30000);
  }
}

const browser = await chromium.launch({ executablePath: undefined, args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } }).catch(async () => {
  return chromium.launch({ executablePath: "/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-linux/headless_shell", args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
});

// Fail fast if the live backend is down.
{
  const health = await fetch(`${BASE}/api/v1/catalog/categories?limit=1`).catch(() => null);
  if (!health || !health.ok) {
    console.error("ABORT: live backend unreachable via the live origin — check the site before crawling");
    process.exit(2);
  }
}

const targets = ONLY
  ? allRoutes.map((r, i) => ({ ...r, index: i })).filter((r) => r.route === ONLY)
  : INDICES
    ? allRoutes.map((r, i) => ({ ...r, index: i })).filter((r) => INDICES.split(",").map(Number).includes(r.index))
    : allRoutes.map((r, i) => ({ ...r, index: i })).slice(START, END);
console.log(`live-crawling ${targets.length} routes [${START}..${END}) viewport=${MOBILE ? "mobile" : "desktop"} pace=${PACE_MS}ms`);
for (const t of targets) {
  let rec = await crawlOne(browser, t, t.index);
  const hit429 = rec.status === 429 || rec.failedRequests.some((u) => u.startsWith("429 "));
  if (hit429) {
    console.log(`RATE-LIMITED ${String(t.index).padStart(3, "0")} ${t.route} — sleeping 90s then retrying once`);
    await sleep(RETRY_WAIT_MS);
    const retry = await crawlOne(browser, t, t.index);
    retry.notes.unshift("429 on first attempt, retried after 90s");
    rec = retry;
  }
  appendResult(JSON.stringify(rec) + "\n");
  console.log(`${rec.verdict === "fail" ? "FAIL" : rec.verdict === "unresolvable-id" ? "SKIP" : "pass"} ${String(t.index).padStart(3, "0")} ${t.route} ${rec.status ?? "-"} ${rec.notes.join("; ")}`);
  await sleep(PACE_MS);
}
await browser.close();
console.log("done");

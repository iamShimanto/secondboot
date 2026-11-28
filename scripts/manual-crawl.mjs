// Manual click-through crawl of all 356 SecondBoot routes.
// Reads frontend/route-inventory.json (+ "/" = 356) and .verify-manual/resolved.json
// for real ids/slugs. Appends one JSON line per route to .verify-manual/results.jsonl.
// Usage:
//   node scripts/manual-crawl.mjs --start 0 --end 50            (desktop, auto context)
//   node scripts/manual-crawl.mjs --start 0 --end 50 --mobile   (390x844, rich pages only)
//   node scripts/manual-crawl.mjs --only /admin/products        (single route, desktop)
// Between batches, restart the backend (rate limiters are in-memory: 600 req/15min
// global) — see scripts/run-crawl-batch.sh.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
const BASE = "http://localhost:3210";
const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const RESULTS = path.join(OUT, "results.jsonl");
const SHOTS = path.join(OUT, "shots");
fs.mkdirSync(SHOTS, { recursive: true });

const args = process.argv.slice(2);
const getArg = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const START = Number(getArg("--start", "0"));
const END = Number(getArg("--end", "356"));
const INDICES = getArg("--indices", "");
const MOBILE = args.includes("--mobile");
const ONLY = getArg("--only", null);

const inv = JSON.parse(fs.readFileSync(path.join(ROOT, "frontend/route-inventory.json"), "utf8"));
const resolved = JSON.parse(fs.readFileSync(path.join(OUT, "resolved.json"), "utf8")).resolved;
// Full 356: "/" first, then the inventory in file order.
const allRoutes = [{ route: "/", file: "src/app/page.tsx", kind: "hand-written", api: "—" }, ...inv];

function concreteUrl(template) {
  if (!template.includes("[")) return template;
  const id = resolved[template];
  if (!id) return null;
  let url = template.replace("[...slug]", id).replace("[slug]", id).replace("[id]", id).replace("[provider]", id);
  return url;
}
function contextFor(route) {
  if (route.startsWith("/admin")) return "owner";
  if (route.startsWith("/account") || route.startsWith("/checkout")) return "customer";
  return "public";
}
function stateFile(ctx, route) {
  // The seed buyer's own records (address, refund, return, ticket) resolve
  // to seed-buyer ids; the regular crawl customer correctly gets 404 for
  // another customer's records (ownership enforcement, not a bug), so those
  // four routes crawl with the seed-buyer session instead.
  const SEED_BUYER_ROUTES = [
    "/account/addresses/[id]/edit",
    "/account/refunds/[id]",
    "/account/returns/[id]",
    "/account/tickets/[id]",
  ];
  if (route && SEED_BUYER_ROUTES.includes(route)) return path.join(OUT, "state-seedbuyer.json");
  return ctx === "owner" ? path.join(OUT, "state-owner.json")
    : ctx === "customer" ? path.join(OUT, "state-customer.json") : null;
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
    rec.notes.push("no seed record for the dynamic segment");
    return rec;
  }
  const ctxName = contextFor(route);
  const ctx = await browser.newContext({ viewport, storageState: stateFile(ctxName, route) ?? undefined });
  const page = await ctx.newPage();
  // If the backend was just killed (another project's pkill on this shared VM),
  // the supervisor restarts it in ~2s — wait for the API to answer before
  // loading the page, so a dead-backend window is not recorded as a page bug.
  for (let attempt = 0; attempt < 6; attempt++) {
    const ok = await fetch(`${BASE}/api/v1/catalog/categories?limit=1`).then((r) => r.ok).catch(() => false);
    if (ok) break;
    if (attempt === 5) {
      await ctx.close();
      return { ...rec, verdict: "infra-down", notes: ["backend unreachable after 10s — re-run this route"] };
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  const consoleErrors = [];
  const failedRequests = [];
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${String(e).slice(0, 200)}`));
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(`console: ${m.text().slice(0, 200)}`); });
  page.on("response", (r) => {
    if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url().replace(BASE, "")}`.slice(0, 220));
  });
  let resp = null;
  try {
    resp = await page.goto(rec.url, { waitUntil: "domcontentloaded", timeout: 20000 });
    await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
    // Settle-wait: the admin shell gates on a client-side /auth/me check and
    // list pages render skeleton rows until their fetch returns — on this
    // 1.5-CPU VM that can take several seconds. A fixed 1.2s wait measured
    // only the 44-char SSR shell ("Checking your session…") and wrongly
    // marked good pages blank. Poll the body length until it stops changing
    // (settled) or 12s elapse, then measure.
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
  // GET /auth/me returns 401 for anonymous visitors — the frontend fires it on
  // every page load. That is the correct unauthenticated response, not a page
  // failure (though it does log a 401 console error on every public page —
  // recorded as a minor finding). Filter it out of the failure signals for
  // public contexts; for logged-in contexts a 401 IS a failure.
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

  // Click-through: on list pages (no dynamic segment), click the first in-app
  // row/detail link inside <main> and record where it lands.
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
    const shot = path.join(SHOTS, `crawl-${MOBILE ? "m" : "d"}-${String(index).padStart(3, "0")}.png`);
    await page.screenshot({ path: shot }).catch(() => {});
    rec.shot = shot;
  }
  await ctx.close();
  return rec;
}

const browser = await chromium.launch({ executablePath: undefined, args: ["--no-sandbox"] }).catch(async () => {
  // Fall back to the installed headless shell explicitly if the default launch fails.
  return chromium.launch({ executablePath: "/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-linux/headless_shell", args: ["--no-sandbox"] });
});

// Fail fast if the backend is down: when it is, Next's /api rewrite answers
// 500 for every API call and every page would be (wrongly) recorded as failed.
{
  const health = await fetch(`${BASE}/api/v1/catalog/categories?limit=1`).catch(() => null);
  if (!health || !health.ok) {
    console.error("ABORT: backend unreachable via the frontend proxy — restart it before crawling");
    process.exit(2);
  }
}

const targets = ONLY
  ? allRoutes.map((r, i) => ({ ...r, index: i })).filter((r) => r.route === ONLY)
  : INDICES
    ? allRoutes.map((r, i) => ({ ...r, index: i })).filter((r) => INDICES.split(",").map(Number).includes(r.index))
    : allRoutes.map((r, i) => ({ ...r, index: i })).slice(START, END);
console.log(`crawling ${targets.length} routes [${START}..${END}) viewport=${MOBILE ? "mobile" : "desktop"}`);
for (const t of targets) {
  const rec = await crawlOne(browser, t, t.index);
  fs.appendFileSync(RESULTS, JSON.stringify(rec) + "\n");
  console.log(`${rec.verdict === "fail" ? "FAIL" : rec.verdict === "unresolvable-id" ? "SKIP" : "pass"} ${String(t.index).padStart(3, "0")} ${t.route} ${rec.status ?? "-"} ${rec.notes.join("; ")}`);
}
await browser.close();
console.log("done");

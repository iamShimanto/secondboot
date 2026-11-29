// Summarize the live crawl: read .verify-manual/results-live-2026-11-29.jsonl
// (one line per route per viewport; if a route was re-run, the LAST line wins)
// and write .verify-manual/run-live-2026-11-29.json with per-viewport counts,
// the fail list and the unresolvable list. Never touches local run files.
// Usage: node scripts/summarize-live.mjs
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const RESULTS = path.join(OUT, "results-live-2026-11-29.jsonl");
const RUN = path.join(OUT, "run-live-2026-11-29.json");

const lines = fs.readFileSync(RESULTS, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
const latest = new Map();
for (const r of lines) latest.set(`${r.viewport}:${r.route}`, r);
const recs = [...latest.values()];

function summarize(viewport) {
  const rs = recs.filter((r) => r.viewport === viewport);
  const c = { viewport, visited: rs.length, pass: 0, passEmpty: 0, fail: 0, unresolvable: 0, infraDown: 0 };
  const fails = [], unres = [], infra = [];
  const consoleErrs = {}, overflow = [];
  for (const r of rs) {
    if (r.verdict === "pass") c.pass++;
    else if (r.verdict === "pass-empty") c.passEmpty++;
    else if (r.verdict === "fail") { c.fail++; fails.push({ route: r.route, index: r.index, url: r.url, status: r.status, notes: r.notes, failedRequests: r.failedRequests, consoleErrors: r.consoleErrors, bodyStart: r.bodyStart, shot: r.shot ?? null }); }
    else if (r.verdict === "unresolvable-id") { c.unresolvable++; unres.push(r.route); }
    else if (r.verdict === "infra-down") { c.infraDown++; infra.push(r.route); }
    if (r.overflow) overflow.push(r.route);
    for (const e of r.consoleErrors ?? []) {
      const key = e.replace(/https?:\/\/[^ ]+/g, "").slice(0, 160);
      consoleErrs[key] = (consoleErrs[key] ?? 0) + 1;
    }
  }
  return { ...c, fails, unresolvable: unres, infraDownRoutes: infra, overflowRoutes: overflow, consoleErrorSummary: consoleErrs };
}

const summary = {
  generatedAt: new Date().toISOString(),
  base: "https://secondboot.byteflyo.shop",
  totalLines: lines.length,
  desktop: summarize("desktop"),
  mobile: summarize("mobile"),
};
fs.writeFileSync(RUN, JSON.stringify(summary, null, 2));
for (const v of ["desktop", "mobile"]) {
  const s = summary[v];
  console.log(`${v}: visited=${s.visited} pass=${s.pass} pass-empty=${s.passEmpty} fail=${s.fail} unresolvable=${s.unresolvable} infra-down=${s.infraDown} overflow=${s.overflowRoutes.length}`);
}
console.log(`fails: ${summary.desktop.fails.length + summary.mobile.fails.length}`);
console.log("wrote", RUN);

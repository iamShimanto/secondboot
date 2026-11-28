// Log in as the seed buyer (seed-buyer@secondboot.test) via the API and save
// a Playwright storage state to .verify-manual/state-seedbuyer.json.
// Used by manual-crawl.mjs for the /account/* detail routes whose resolved
// ids belong to the seed buyer (address, refund, return, ticket) — the
// regular crawl customer (state-customer.json) correctly gets 404 for
// another customer's records (ownership enforcement, not a bug).
// Usage: SB_API_BASE=http://localhost:4001 node scripts/seedbuyer-login.mjs
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const API = process.env.SB_API_BASE ?? "http://localhost:4001";

// The CSRF cookie is issued by the global csrfIssue middleware on any GET;
// the login POST then needs it back as both cookie and X-CSRF-Token header.
const pre = await fetch(`${API}/api/v1/auth/me`);
const preCookies = pre.headers.getSetCookie ? pre.headers.getSetCookie() : [];
let csrf = "";
for (const header of preCookies) {
  const [pair] = header.split(";").map((s) => s.trim());
  const [k, v] = pair.split("=");
  if (k === "sb_csrf") csrf = v;
}
if (!csrf) {
  console.error("no sb_csrf cookie issued by GET /auth/me");
  process.exit(1);
}
const res = await fetch(`${API}/api/v1/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Cookie: `sb_csrf=${csrf}`, "X-CSRF-Token": csrf },
  body: JSON.stringify({ email: "seed-buyer@secondboot.test", password: "Customer123!Seed" }),
});
if (!res.ok) {
  console.error("seed-buyer login failed:", res.status, await res.text());
  process.exit(1);
}
const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
const cookies = [];
for (const header of setCookie) {
  const [pair, ...attrs] = header.split(";").map((s) => s.trim());
  const [name, value] = pair.split("=");
  const expires = attrs.find((a) => a.toLowerCase().startsWith("expires="));
  cookies.push({
    name,
    value,
    domain: "localhost",
    path: "/",
    expires: expires ? Math.floor(new Date(expires.slice(8)).getTime() / 1000) : -1,
    httpOnly: attrs.some((a) => a.toLowerCase() === "httponly"),
    secure: false,
    sameSite: "Lax",
  });
}
if (!cookies.some((c) => c.name === "sb_session")) {
  console.error("no sb_session cookie in login response");
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "state-seedbuyer.json"), JSON.stringify({ cookies, origins: [] }, null, 2));
console.log("seed-buyer state saved:", cookies.map((c) => c.name).join(", "));

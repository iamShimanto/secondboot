// Debug auth failures — prints statuses + error bodies only, NEVER passwords.
import fs from "node:fs";
const env = {};
for (const line of fs.readFileSync("/home/hatch/workspace/secondboot/backend/.env", "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim();
}
const API = "http://localhost:4000/api/v1";
async function csrf() {
  const r = await fetch(`${API}/catalog/categories`);
  const setCookie = r.headers.get("set-cookie") || "";
  const m = setCookie.match(/sb_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}
const token = await csrf();
console.log("csrf token present:", !!token);
async function post(path, body) {
  const r = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { "x-csrf-token": token } : {}), cookie: token ? `sb_csrf=${encodeURIComponent(token)}` : "" },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  console.log(path, "->", r.status, text.slice(0, 500));
}
// 1. register with the same payload the browser used
await post("/auth/register", { fullName: "Debug User", email: `debug-${Date.now()}@example.com`, phone: "+8801712345678", password: "DebugPass123!", consent: true });
await post("/auth/register", { name: "Debug User", email: `debug2-${Date.now()}@example.com`, phone: "+8801712345678", password: "DebugPass123!", consent: true });
// 2. owner login with env password
await post("/auth/login", { identifier: env.BOOTSTRAP_OWNER_EMAIL, password: env.BOOTSTRAP_OWNER_PASSWORD });
// 3. owner login with seed default
await post("/auth/login", { identifier: env.BOOTSTRAP_OWNER_EMAIL, password: "Owner123!ChangeMe" });
// 4. owner login with email field name variants
await post("/auth/login", { email: env.BOOTSTRAP_OWNER_EMAIL, password: env.BOOTSTRAP_OWNER_PASSWORD });

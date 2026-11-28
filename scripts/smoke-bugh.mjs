// Bug H live smoke: owner API login (MFA enroll/confirm/challenge via the API,
// like the integration tests) + one request per new GET route, + a real guest
// COD checkout + guest-track with the returned tracking token.
// Usage: node scripts/smoke-bugh.mjs [backend-base]
// Prints "<status> <path> <evidence>" per route and exits non-zero on any
// non-2xx (except the intentional 404 checks). No browser needed.
delete process.env.NODE_USE_ENV_PROXY;
process.env.NO_PROXY = "*";
import { execSync } from "node:child_process";
import fs from "node:fs";

const BASE = process.argv[2] ?? "http://localhost:4001";
const ROOT = "/home/hatch/workspace/secondboot";
const envFile = fs.readFileSync(`${ROOT}/backend/.env`, "utf8");
const getEnv = (k) => {
  const m = envFile.match(new RegExp(`^${k}=(.*)$`, "m"));
  return m ? m[1].trim() : "";
};
// Dedicated smoke admin (owner role, created in the dev DB by hand — see the
// Bug H report). The real owner already has MFA enrolled by the manual crawl
// and its TOTP secret is not available to this script, so the smoke logs in
// as this user instead and enrolls MFA fresh (the MFAFactor row is wiped by
// the DB step in the report before re-running, so enroll must not 409).
const OWNER_EMAIL = "smoke-admin@secondboot.test";
const OWNER_PASSWORD = "Smoke123!ChangeMe";
const INTERNAL_TOKEN = getEnv("INTERNAL_API_TOKEN") || "";

const cookies = new Map();
let csrf = "";
function storeCookies(res) {
  const raw = res.headers.getSetCookie?.() ?? [];
  for (const c of raw) {
    const [pair] = c.split(";");
    const [k, v] = (pair ?? "").split("=");
    if (k && v !== undefined) {
      cookies.set(k.trim(), v.trim());
      if (k.trim() === "sb_csrf") csrf = v.trim();
    }
  }
}
function cookieHeader() {
  return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}
async function req(method, path, body, extraHeaders = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Cookie: cookieHeader(),
      ...(csrf ? { "X-CSRF-Token": csrf } : {}),
      ...extraHeaders,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  storeCookies(res);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return { status: res.status, json, text };
}
async function totp(secret) {
  // TOTP via the backend's own lib (same code the tests use).
  const { generateTotp } = await import(`${ROOT}/backend/dist/lib/mfa.js`).catch(() => ({}));
  if (generateTotp) return generateTotp(secret);
  const { execSync: ex } = await import("node:child_process");
  return ex(`node ${ROOT}/scripts/owner-totp.mjs`, { encoding: "utf8" }).trim();
}

let failures = 0;
function check(label, res, expectStatus = 200) {
  const ok = res.status === expectStatus;
  if (!ok) failures++;
  const data = res.json?.data;
  const evidence = Array.isArray(data)
    ? `n=${data.length} total=${res.json?.meta?.total ?? "?"}`
    : data && typeof data === "object"
      ? `keys=${Object.keys(data).slice(0, 6).join(",")}`
      : (res.json?.error?.code ?? res.text.slice(0, 80));
  console.log(`${ok ? "PASS" : "FAIL"} ${res.status} ${label} :: ${evidence}`);
  return res;
}

async function main() {
  // --- owner login (fresh seed: MFA not enrolled) ---
  await req("GET", "/health/live");
  let login = await req("POST", "/api/v1/auth/login", { email: OWNER_EMAIL, password: OWNER_PASSWORD });
  if (login.status === 403 && login.json?.error?.code === "MFA_REQUIRED") {
    const enroll = await req("POST", "/api/v1/auth/mfa/enroll", {});
    check("POST /auth/mfa/enroll", enroll, 201);
    if (enroll.status !== 201) {
      throw new Error("MFA already enrolled for the smoke admin (enroll 409) — wipe its MFAFactor row in the dev DB first: DELETE FROM \"MFAFactor\" WHERE \"userId\" IN (SELECT id FROM \"User\" WHERE email='smoke-admin@secondboot.test');");
    }
    const secret = enroll.json.data.secret;
    const confirm = await req("POST", "/api/v1/auth/mfa/confirm", { code: await totp(secret) });
    check("POST /auth/mfa/confirm", confirm, 200);
    const challenge = await req("POST", "/api/v1/auth/mfa/challenge", { code: await totp(secret) });
    check("POST /auth/mfa/challenge", challenge, 200);
    login = await req("GET", "/api/v1/auth/me");
    check("GET /auth/me (owner)", login, 200);
  } else {
    check("POST /auth/login (owner)", login, 200);
  }

  // Resolve seeded ids straight from the API where possible.
  const get = async (path) => req("GET", path);
  const catList = await get("/api/v1/admin/categories?page=1&limit=5");
  check("GET /admin/categories", catList);
  const catId = catList.json?.data?.[0]?.id;
  const brandList = await get("/api/v1/admin/brands?page=1&limit=5");
  check("GET /admin/brands", brandList);
  const brandId = brandList.json?.data?.find((b) => b.slug === "dell")?.id ?? brandList.json?.data?.[0]?.id;
  const modelList = await get("/api/v1/admin/models?page=1&limit=5");
  check("GET /admin/models", modelList);
  const modelId = modelList.json?.data?.[0]?.id;
  const variantList = await get("/api/v1/admin/variants?page=1&limit=5");
  check("GET /admin/variants", variantList);
  const variantId = variantList.json?.data?.[0]?.id;
  const attrList = await get("/api/v1/admin/attributes?page=1&limit=5");
  check("GET /admin/attributes", attrList);
  const attrId = attrList.json?.data?.[0]?.id;
  const groupList = await get("/api/v1/admin/attribute-groups?page=1&limit=5");
  check("GET /admin/attribute-groups", groupList);
  const groupId = groupList.json?.data?.[0]?.id;
  const condList = await get("/api/v1/admin/conditions?page=1&limit=5");
  check("GET /admin/conditions", condList);
  const condId = condList.json?.data?.[0]?.id;
  const bundleList = await get("/api/v1/admin/bundles?page=1&limit=5");
  check("GET /admin/bundles", bundleList);
  const bundleId = bundleList.json?.data?.[0]?.id;
  const listingList = await get("/api/v1/admin/listings?page=1&limit=5");
  check("GET /admin/listings", listingList);
  const listingId = listingList.json?.data?.[0]?.id;

  check("GET /admin/categories/tree", await get("/api/v1/admin/categories/tree"));
  if (catId) {
    check("GET /admin/categories/:id", await get(`/api/v1/admin/categories/${catId}`));
    check("GET /admin/categories/:id/attributes", await get(`/api/v1/admin/categories/${catId}/attributes`));
  }
  if (brandId) check("GET /admin/brands/:id", await get(`/api/v1/admin/brands/${brandId}`));
  if (modelId) check("GET /admin/models/:id", await get(`/api/v1/admin/models/${modelId}`));
  if (variantId) {
    check("GET /admin/variants/:id", await get(`/api/v1/admin/variants/${variantId}`));
    check("GET /admin/compatibility?variantId=", await get(`/api/v1/admin/compatibility?variantId=${variantId}`));
  }
  if (attrId) check("GET /admin/attributes/:id", await get(`/api/v1/admin/attributes/${attrId}`));
  if (groupId) check("GET /admin/attribute-groups/:id", await get(`/api/v1/admin/attribute-groups/${groupId}`));
  if (condId) check("GET /admin/conditions/:id", await get(`/api/v1/admin/conditions/${condId}`));
  if (bundleId) check("GET /admin/bundles/:id", await get(`/api/v1/admin/bundles/${bundleId}`));
  if (listingId) check("GET /admin/listings/:id", await get(`/api/v1/admin/listings/${listingId}`));
  check("GET /admin/listings/scheduled", await get("/api/v1/admin/listings/scheduled"));

  const whList = await get("/api/v1/admin/warehouses");
  check("GET /admin/warehouses", whList);
  const whId = whList.json?.data?.[0]?.id;
  if (whId) {
    check("GET /admin/warehouses/:id", await get(`/api/v1/admin/warehouses/${whId}`));
    check("GET /admin/warehouses/:id/stock", await get(`/api/v1/admin/warehouses/${whId}/stock`));
  }
  const inspList = await get("/api/v1/admin/inspections?page=1&limit=5");
  check("GET /admin/inspections", inspList);
  const inspId = inspList.json?.data?.[0]?.id;
  if (inspId) {
    check("GET /admin/inspections/:id", await get(`/api/v1/admin/inspections/${inspId}`));
    check("GET /admin/inspections/:id/results", await get(`/api/v1/admin/inspections/${inspId}/results`));
    check("GET /admin/inspections/:id/review", await get(`/api/v1/admin/inspections/${inspId}/review`));
  }
  const repList = await get("/api/v1/admin/repairs?page=1&limit=5");
  check("GET /admin/repairs", repList);
  const repId = repList.json?.data?.[0]?.id;
  if (repId) check("GET /admin/repairs/:id", await get(`/api/v1/admin/repairs/${repId}`));
  const spList = await get("/api/v1/admin/supplier-payments?page=1&limit=5");
  check("GET /admin/supplier-payments", spList);
  const spId = spList.json?.data?.[0]?.id;
  if (spId) check("GET /admin/supplier-payments/:id", await get(`/api/v1/admin/supplier-payments/${spId}`));
  const srList = await get("/api/v1/admin/supplier-returns?page=1&limit=5");
  check("GET /admin/supplier-returns", srList);
  const srId = srList.json?.data?.[0]?.id;
  if (srId) check("GET /admin/supplier-returns/:id", await get(`/api/v1/admin/supplier-returns/${srId}`));

  const roleList = await get("/api/v1/admin/roles");
  check("GET /admin/roles", roleList);
  const roleId = roleList.json?.data?.[0]?.id;
  if (roleId) check("GET /admin/roles/:id", await get(`/api/v1/admin/roles/${roleId}`));
  const staffList = await get("/api/v1/admin/staff?page=1&limit=5");
  check("GET /admin/staff", staffList);
  const staffId = staffList.json?.data?.[0]?.id;
  if (staffId) check("GET /admin/staff/:id", await get(`/api/v1/admin/staff/${staffId}`));
  const ticketList = await get("/api/v1/admin/tickets?page=1&limit=5");
  check("GET /admin/tickets", ticketList);
  const ticketId = ticketList.json?.data?.[0]?.id;
  if (ticketId) check("GET /admin/tickets/:id", await get(`/api/v1/admin/tickets/${ticketId}`));
  check("GET /admin/integrations/sslcommerz", await get("/api/v1/admin/integrations/sslcommerz"));
  check("GET /admin/integrations/events", await get("/api/v1/admin/integrations/events?page=1&limit=5"));
  check("GET /admin/integrations/jobs", await get("/api/v1/admin/integrations/jobs?page=1&limit=5"));
  check("GET /admin/integrations/health", await get("/api/v1/admin/integrations/health"));

  // The two former 500s + the guard.
  check("GET /admin/orders/cancellations", await get("/api/v1/admin/orders/cancellations?page=1&limit=5"));
  check("GET /admin/orders/queue", await get("/api/v1/admin/orders/queue?page=1&limit=5"));
  check("GET /admin/orders/not-a-uuid (must 404, not 500)", await get("/api/v1/admin/orders/not-a-uuid"), 404);
  check("GET /admin/orders/00000000-… (unknown uuid 404)", await get("/api/v1/admin/orders/00000000-0000-0000-0000-000000000000"), 404);

  // Account reads on the seed buyer's order (owner can see admin, not account — use a fresh customer).
  const custEmail = `smoke-${Date.now()}@test.local`;
  const custCookies = new Map();
  let custCsrf = "";
  const custReq = async (method, path, body) => {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Cookie: [...custCookies.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
        ...(custCsrf ? { "X-CSRF-Token": custCsrf } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(";");
      const [k, v] = (pair ?? "").split("=");
      if (k && v !== undefined) {
        custCookies.set(k.trim(), v.trim());
        if (k.trim() === "sb_csrf") custCsrf = v.trim();
      }
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: res.status, json, text };
  };
  await custReq("GET", "/health/live");
  const reg = await custReq("POST", "/api/v1/auth/register", { email: custEmail, password: "Customer123!", fullName: "Smoke Customer", phone: `017${String(Date.now() % 100000000).padStart(8, "0")}` });
  check("POST /auth/register (smoke customer)", reg, 201);
  const custLogin = await custReq("POST", "/api/v1/auth/login", { email: custEmail, password: "Customer123!" });
  check("POST /auth/login (smoke customer)", custLogin, 200);
  const myOrders = await custReq("GET", "/api/v1/account/orders?page=1&limit=5");
  check("GET /account/orders (smoke customer, may be empty)", myOrders, 200);
  check("GET /account/refunds (smoke customer)", await custReq("GET", "/api/v1/account/refunds"), 200);
  check("GET /account/sessions (smoke customer)", await custReq("GET", "/api/v1/account/sessions"), 200);

  // Guest COD checkout (real token) + guest track. Uses a fresh guest cookie jar.
  const guestCookies = new Map();
  let guestCsrf = "";
  const guestReq = async (method, path, body, extra = {}) => {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Cookie: [...guestCookies.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
        ...(guestCsrf ? { "X-CSRF-Token": guestCsrf } : {}),
        ...extra,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(";");
      const [k, v] = (pair ?? "").split("=");
      if (k && v !== undefined) {
        guestCookies.set(k.trim(), v.trim());
        if (k.trim() === "sb_csrf") guestCsrf = v.trim();
      }
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: res.status, json, text };
  };
  await guestReq("GET", "/health/live");
  const cable = await (await fetch(`${BASE}/api/v1/catalog/products?limit=1&search=cable`)).json().catch(() => null);
  const cableSlug = "usb-c-cable-1m";
  const prodRes = await fetch(`${BASE}/api/v1/catalog/products/${cableSlug}`);
  const prod = await prodRes.json();
  const listingId2 = prod?.data?.id;
  console.log(`guest product lookup ${cableSlug}: ${prodRes.status} listingId=${listingId2 ?? "?"}`);
  if (listingId2) {
    const add = await guestReq("POST", "/api/v1/cart/items", { listingId: listingId2, quantity: 1 });
    check("POST /cart/items (guest)", add, 201);
    const cartId = add.json?.data?.id;
    const address = { recipient: "Guest Smoke", phone: "01712345678", division: "Dhaka", district: "Dhaka", area: "Uttara", lines: "House 1, Road 1", postalCode: "1230" };
    const quote = await guestReq("POST", "/api/v1/checkout/quote", { cartId, address });
    check("POST /checkout/quote (guest)", quote, 201);
    const quoteId = quote.json?.data?.id;
    const order = await guestReq("POST", "/api/v1/checkout/orders", {
      quoteId, cartId,
      contact: { name: "Guest Smoke", email: "guest-smoke@test.local", phone: "01712345678" },
      address, paymentMethod: "COD", acceptedTermsVersion: "terms-v1",
    }, { "Idempotency-Key": `smoke-guest-${Date.now()}` });
    check("POST /checkout/orders (guest COD)", order, 201);
    const placed = order.json?.data?.order;
    const token = order.json?.data?.trackingToken;
    console.log(`guest order: number=${placed?.number} trackingToken=${typeof token === "string" ? `present (${token.length} chars)` : "MISSING"}`);
    if (placed?.number && token) {
      const tracked = await guestReq("GET", `/api/v1/orders/guest/track?number=${encodeURIComponent(placed.number)}&token=${encodeURIComponent(token)}`);
      check("GET /orders/guest/track (real token)", tracked, 200);
      const wrong = await guestReq("GET", `/api/v1/orders/guest/track?number=${encodeURIComponent(placed.number)}&token=wrong-token`);
      check("GET /orders/guest/track (wrong token → 404)", wrong, 404);
      // Account invoice/tracking for the same order as the signed-in customer who just ordered? No —
      // the guest order belongs to no customer; verify the seed buyer's order instead via admin order list.
      const adminOrders = await get("/api/v1/admin/orders?page=1&limit=1");
      const firstOrder = adminOrders.json?.data?.[0];
      if (firstOrder?.customerId) {
        console.log(`note: account invoice/tracking smoke needs that customer's session; covered by integration tests (invoice INV-… + timeline)`);
      }
    }
  }

  // Internal-token bypass, live (only if a token is configured in backend/.env).
  if (INTERNAL_TOKEN) {
    const withToken = await req("GET", "/health/live", undefined, { "X-Internal-Token": INTERNAL_TOKEN });
    check("GET /health/live + X-Internal-Token", withToken, 200);
    console.log("internal-token bypass: header accepted (limit exemption is covered by the integration test with a low test limit)");
  } else {
    console.log("note: INTERNAL_API_TOKEN not set in backend/.env — live bypass check skipped (integration test covers it)");
  }

  console.log(failures === 0 ? "SMOKE OK" : `SMOKE FAILURES: ${failures}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("smoke crashed:", err);
  process.exit(1);
});

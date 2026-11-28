// Bounded test-data enrichment for the manual crawl: create the handful of
// records the seed does not provide, via the real admin/customer APIs as the
// owner + a customer. Each create resolves several [id] routes.
// Reads .verify-manual/state-owner.json + state-customer.json (saved by
// manual-flows.mjs) and .verify-manual/resolved.json for warehouse/variant ids.
// Usage: node scripts/enrich-seed.mjs
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const BASE = (process.env.SB_API_BASE ?? "http://localhost:4000") + "/api/v1";

function loadState(name) {
  const s = JSON.parse(fs.readFileSync(path.join(OUT, name), "utf8"));
  const cookies = s.cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  const csrf = s.cookies.find((c) => c.name === "sb_csrf")?.value ?? "";
  return { cookies, csrf };
}
async function call(state, method, p, body) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: { "Content-Type": "application/json", Cookie: state.cookies, "X-CSRF-Token": state.csrf },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* plain-text error (e.g. 429) */ }
  return { status: res.status, json, text: text.slice(0, 200) };
}

const owner = loadState("state-owner.json");
const customer = loadState("state-customer.json");
const resolved = JSON.parse(fs.readFileSync(path.join(OUT, "resolved.json"), "utf8"));
const warehouseId = resolved.ids.warehouse;
const variantId = resolved.ids.variant;
const orderId = resolved.ids.order;

const results = {};
// 1. Supplier
let r = await call(owner, "POST", "/admin/suppliers", {
  name: "Dhaka Electronics Wholesale", contactName: "Tanvir Ahmed",
  phone: "+8801711002200", email: "sales@dhaka-electronics.test", address: "Bashundhara R/A, Dhaka",
});
results.supplier = { status: r.status, id: r.json?.data?.id ?? null };
console.log("supplier", r.status, r.json?.data?.id ?? r.text);
// 2. Purchase order (needs the supplier + warehouse + a variant)
if (results.supplier.id && warehouseId && variantId) {
  r = await call(owner, "POST", "/admin/purchase-orders", {
    supplierId: results.supplier.id, warehouseId, currency: "BDT",
    lines: [{ variantId, orderedQty: 5, unitCost: 8000000 }],
  });
  results.purchaseOrder = { status: r.status, id: r.json?.data?.id ?? null };
  console.log("purchaseOrder", r.status, r.json?.data?.id ?? r.text);
}
// 3. Blog category + blog post
r = await call(owner, "POST", "/admin/blog-categories", { slug: "guides", name: "Guides" });
results.blogCategory = { status: r.status, id: r.json?.data?.id ?? null };
console.log("blogCategory", r.status, r.json?.data?.id ?? r.text);
r = await call(owner, "POST", "/admin/blogs", {
  slug: "buying-used-laptops-safely", title: "Buying used laptops safely",
  bodyHtml: "<p>Check the battery health, the screen and the warranty before you pay.</p>",
  categoryId: results.blogCategory.id ?? undefined,
});
results.blogPost = { status: r.status, id: r.json?.data?.id ?? null, slug: "buying-used-laptops-safely" };
console.log("blogPost", r.status, r.json?.data?.id ?? r.text);
// Publish it: the public /blog/[slug] page only serves PUBLISHED posts.
if (results.blogPost.id) {
  r = await call(owner, "POST", `/admin/blogs/${results.blogPost.id}/publish`, {});
  console.log("blogPost publish", r.status, r.json?.data?.status ?? r.text);
}
// 4. FAQ
r = await call(owner, "POST", "/admin/faqs", {
  question: "How does the 7-day return work?", answer: "Return the device in its original condition within 7 days for a full refund.", category: "Returns", status: "PUBLISHED",
});
results.faq = { status: r.status, id: r.json?.data?.id ?? null };
console.log("faq", r.status, r.json?.data?.id ?? r.text);
// 5. Banner
r = await call(owner, "POST", "/admin/banners", { title: "Eid Sale — up to 20% off verified devices", position: "home-hero" });
results.banner = { status: r.status, id: r.json?.data?.id ?? null };
console.log("banner", r.status, r.json?.data?.id ?? r.text);
// 6. Customer ticket (linked to the latest order)
r = await call(customer, "POST", "/account/tickets", {
  subject: "Delivery question about my order", body: "When will my order be dispatched?", orderId,
});
results.ticket = { status: r.status, id: r.json?.data?.id ?? null };
console.log("ticket", r.status, r.json?.data?.id ?? r.text);

fs.writeFileSync(path.join(OUT, "enriched.json"), JSON.stringify(results, null, 2));
console.log("wrote .verify-manual/enriched.json");

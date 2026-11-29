// LIVE id resolver: resolve real ids/slugs for the dynamic routes in
// frontend/route-inventory.json from the LIVE API (owner session), NOT the
// local DB. Writes .verify-manual/resolved-live.json:
// { "<route template>": "<concrete segment>" | null }.
// null = unresolvable-id (no live record). Read-only GETs only.
// Usage: node scripts/resolve-ids-live.mjs
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/home/hatch/workspace/secondboot/frontend/package.json");
const { chromium } = require("@playwright/test");
const BASE = "https://secondboot.byteflyo.shop";
const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
const STATE = path.join(OUT, "state-owner-live.json");

if (!fs.existsSync(STATE)) {
  console.error("ABORT: run scripts/owner-login-live.mjs first (no state-owner-live.json)");
  process.exit(2);
}

// key -> list of candidate GET paths (first 200 with a usable row wins)
const CANDIDATES = {
  order: ["/api/v1/admin/orders"],
  address: [], // no admin address list; live crawl customer owns none
  ticket: ["/api/v1/admin/tickets"],
  refund: ["/api/v1/admin/refunds"],
  returnReq: ["/api/v1/admin/returns"],
  warrantyClaim: ["/api/v1/admin/warranty-claims"],
  customerProfile: ["/api/v1/admin/customers"],
  model: ["/api/v1/admin/models", "/api/v1/catalog/models"],
  variant: ["/api/v1/admin/variants", "/api/v1/catalog/variants"],
  listing: ["/api/v1/admin/listings"],
  unit: ["/api/v1/admin/units"],
  batch: ["/api/v1/admin/batches"],
  category: ["/api/v1/admin/categories", "/api/v1/catalog/categories"],
  brand: ["/api/v1/admin/brands", "/api/v1/catalog/brands"],
  attribute: ["/api/v1/admin/attributes", "/api/v1/catalog/attributes"],
  attributeGroup: ["/api/v1/admin/attribute-groups"],
  condition: ["/api/v1/admin/conditions", "/api/v1/catalog/conditions"],
  coupon: ["/api/v1/admin/coupons"],
  promotion: ["/api/v1/admin/promotions"],
  supplier: ["/api/v1/admin/suppliers"],
  purchaseOrder: ["/api/v1/admin/purchase-orders"],
  shipment: ["/api/v1/admin/shipments"],
  inspection: ["/api/v1/admin/inspections"],
  inspectionTemplate: ["/api/v1/admin/inspection-templates"],
  auditLog: ["/api/v1/admin/audit"],
  role: ["/api/v1/admin/roles"],
  warehouse: ["/api/v1/admin/warehouses"],
  shippingZone: ["/api/v1/admin/shipping-zones"],
  blogPost: ["/api/v1/admin/blogs", "/api/v1/content/blogs"],
  blogCategory: ["/api/v1/admin/blog-categories"],
  faq: ["/api/v1/admin/faqs", "/api/v1/content/faqs"],
  banner: ["/api/v1/admin/banners"],
  cmsPage: ["/api/v1/admin/pages"],
  policyVersion: ["/api/v1/admin/policy-versions"],
  codSettlement: ["/api/v1/admin/cod-settlements"],
  codCollection: ["/api/v1/admin/cod-collections"],
  payment: ["/api/v1/admin/payments"],
  paymentReconciliation: ["/api/v1/admin/reconciliation"],
  deliveryException: ["/api/v1/admin/delivery-exceptions"],
  cancellation: ["/api/v1/admin/cancellations"],
  packing: ["/api/v1/admin/shipments"],
  picking: ["/api/v1/admin/shipments"],
  pickup: ["/api/v1/admin/returns"],
  part: ["/api/v1/admin/parts"],
  repair: ["/api/v1/admin/repairs"],
  serviceJob: ["/api/v1/admin/service-jobs"],
  replacement: ["/api/v1/admin/replacements"],
  exportJob: ["/api/v1/admin/export-jobs", "/api/v1/admin/reports/exports"],
  stockCount: ["/api/v1/admin/counts"],
  adjustment: ["/api/v1/admin/adjustments"],
  transfer: ["/api/v1/admin/transfers"],
  reservation: ["/api/v1/admin/reservations"],
  supplierPayment: ["/api/v1/admin/supplier-payments"],
  supplierReturn: ["/api/v1/admin/supplier-returns"],
  receipt: ["/api/v1/admin/receipts"],
  creditNote: ["/api/v1/admin/credit-notes"],
  expense: ["/api/v1/admin/expenses"],
  invoice: ["/api/v1/admin/invoices"],
  journal: ["/api/v1/admin/ledger/journals", "/api/v1/admin/journals"],
  notification: ["/api/v1/admin/notifications", "/api/v1/admin/notification-templates"],
  providerEvent: ["/api/v1/admin/events", "/api/v1/admin/integrations/events"],
  jobExecution: ["/api/v1/admin/jobs", "/api/v1/admin/integrations/jobs"],
  warrantyPolicy: ["/api/v1/admin/warranty-policies"],
  bundle: ["/api/v1/admin/bundles", "/api/v1/catalog/bundles"],
  staffUser: ["/api/v1/admin/staff"],
  customerUser: ["/api/v1/admin/customers"],
};

// Deploy-test masters (task brief): prefer these rows when present.
const PREFER = {
  category: (r) => r.slug === "deploy-test",
  brand: (r) => r.slug === "deploy-test-brand",
  variant: (r) => r.sku === "DEPLOY-A54-8-128",
  unit: (r) => r.serial === "UNIT-DEPLOY-A54-001" || r.serialNumber === "UNIT-DEPLOY-A54-001",
  warehouse: (r) => r.code === "WH-DEPLOY-01",
  condition: (r) => r.slug === "deploy-like-new",
};

function rowsOf(json) {
  if (!json) return [];
  const d = json.data ?? json;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d?.items)) return d.items;
  if (Array.isArray(d?.rows)) return d.rows;
  if (d && typeof d === "object" && d.id) return [d];
  return [];
}

const browser = await chromium.launch({ args: ["--no-sandbox"], proxy: { server: "http://127.0.0.1:18081" } });
const ctx = await browser.newContext({ storageState: STATE });
const page = await ctx.newPage();
await page.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => {});

const ids = {};
const probeLog = {};
for (const [key, paths] of Object.entries(CANDIDATES)) {
  ids[key] = null;
  for (const p of paths) {
    const url = `${p}${p.includes("?") ? "&" : "?"}page=1&limit=50`;
    const res = await page.evaluate(async (u) => {
      const r = await fetch(u);
      const t = await r.text();
      let j = null; try { j = JSON.parse(t); } catch {}
      return { status: r.status, json: j, raw: t.slice(0, 150) };
    }, url).catch((e) => ({ status: 0, json: null, raw: String(e).slice(0, 120) }));
    probeLog[`${key}:${p}`] = res.status;
    const rows = rowsOf(res.json);
    if (res.status === 200 && rows.length) {
      const prefer = PREFER[key];
      const row = (prefer ? rows.find(prefer) : null) ?? rows[0];
      // CRM/staff endpoints are keyed by USER id, not the profile row id.
      ids[key] = row.userId ?? row.id ?? null;
      ids[`${key}Row`] = row;
      console.log(`${key}: ${p} -> ${rows.length} rows, using ${String(ids[key]).slice(0, 13)}…`);
      break;
    } else {
      console.log(`${key}: ${p} -> ${res.status}${res.status === 200 ? " (0 rows)" : ""}`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

// Public slugs (unauthenticated shapes).
async function pub(p) {
  const res = await page.evaluate(async (u) => {
    const r = await fetch(u);
    const t = await r.text();
    let j = null; try { j = JSON.parse(t); } catch {}
    return { status: r.status, json: j };
  }, p).catch(() => ({ status: 0, json: null }));
  await new Promise((r) => setTimeout(r, 250));
  return res;
}
const products = await pub("/api/v1/catalog/products?limit=1");
const productSlug = rowsOf(products.json)[0]?.slug ?? null;
const collections = await pub("/api/v1/catalog/collections");
const collectionSlug = rowsOf(collections.json)[0]?.slug ?? null;
const deals = await pub("/api/v1/catalog/deals");
const dealRows = rowsOf(deals.json);
const promoCode = dealRows[0]?.promotion?.code ?? dealRows[0]?.code ?? ids.promotionRow?.code ?? null;
const bundlesPub = await pub("/api/v1/catalog/bundles");
const bundleSlug = rowsOf(bundlesPub.json)[0]?.slug ?? ids.bundleRow?.slug ?? null;
const blogSlug = ids.blogPostRow?.slug ?? null;
const blogCatSlug = ids.blogCategoryRow?.slug ?? null;
const faqSlug = ids.faqRow?.id ?? null;
const categorySlug = ids.categoryRow?.slug ?? null;
const brandSlug = ids.brandRow?.slug ?? null;

const orderRows = ids.orderRow ? [ids.orderRow] : [];
const orderPlaced = null; // no orders on live (verified below if any row exists)
const invoiceOrder = ids.invoiceRow?.orderId ?? null;

const R = {};
const put = (route, value) => { R[route] = value ?? null; };
// LIVE: the only live order is the deploy-test GUEST order (cancelled) — no
// order is owned by any customer, so the account order routes have no live
// record for the crawl customer and stay unresolvable. Admin routes below
// still use ids.order (the real guest order id).
put("/account/addresses/[id]/edit", ids.address);
put("/account/orders/[id]", null);
put("/account/orders/[id]/cancel", null);
put("/account/orders/[id]/invoice", null);
put("/account/orders/[id]/tracking", null);
put("/account/refunds/[id]", ids.refund);
put("/account/returns/[id]", ids.returnReq);
put("/account/tickets/[id]", ids.ticket);
put("/account/warranty/[id]", ids.warrantyClaim);
put("/admin/attribute-groups/[id]", ids.attributeGroup);
put("/admin/attributes/[id]", ids.attribute);
put("/admin/attributes/[id]/edit", ids.attribute);
put("/admin/audit/[id]", ids.auditLog);
put("/admin/brands/[id]", ids.brand);
put("/admin/brands/[id]/edit", ids.brand);
put("/admin/bundles/[id]", ids.bundle);
put("/admin/categories/[id]", ids.category);
put("/admin/categories/[id]/attributes", ids.category);
put("/admin/categories/[id]/edit", ids.category);
put("/admin/cms/banners/[id]", ids.banner);
put("/admin/cms/banners/[id]/edit", ids.banner);
put("/admin/cms/blog/[id]", ids.blogPost);
put("/admin/cms/blog/[id]/edit", ids.blogPost);
put("/admin/cms/pages/[id]", ids.cmsPage);
put("/admin/cms/pages/[id]/edit", ids.cmsPage);
put("/admin/cms/pages/[id]/preview", ids.cmsPage);
put("/admin/cms/policies/[id]", ids.policyVersion);
put("/admin/cod/collections/[id]", ids.codCollection);
put("/admin/cod/settlements/[id]", ids.codSettlement);
put("/admin/conditions/[id]", ids.condition);
put("/admin/coupons/[id]", ids.coupon);
put("/admin/coupons/[id]/edit", ids.coupon);
put("/admin/coupons/[id]/redemptions", ids.coupon);
put("/admin/customers/[id]", ids.customerUser);
put("/admin/customers/[id]/claims", ids.customerUser);
put("/admin/customers/[id]/notes", ids.customerUser);
put("/admin/customers/[id]/orders", ids.customerUser);
put("/admin/delivery-exceptions/[id]", ids.shipment);
put("/admin/finance/credit-notes/[id]", ids.creditNote);
put("/admin/finance/expenses/[id]", ids.expense);
put("/admin/finance/invoices/[id]", ids.invoice);
put("/admin/finance/journals/[id]", ids.journal);
put("/admin/finance/payments/[id]", ids.payment);
put("/admin/finance/reconciliation/[id]", ids.paymentReconciliation);
put("/admin/inspection-templates/[id]", ids.inspectionTemplate);
put("/admin/inspection-templates/[id]/edit", ids.inspectionTemplate);
put("/admin/inspections/[id]", ids.inspection);
put("/admin/inspections/[id]/results", ids.inspection);
put("/admin/inspections/[id]/review", ids.inspection);
put("/admin/integrations/[provider]", "sslcommerz");
put("/admin/integrations/events/[id]", ids.providerEvent);
put("/admin/integrations/jobs/[id]", ids.jobExecution);
put("/admin/inventory/adjustments/[id]", ids.adjustment);
put("/admin/inventory/batches/[id]", ids.batch);
put("/admin/inventory/counts/[id]", ids.stockCount);
put("/admin/inventory/reservations/[id]", ids.reservation);
put("/admin/inventory/transfers/[id]", ids.transfer);
put("/admin/inventory/transfers/[id]/receive", ids.transfer);
put("/admin/inventory/units/[id]", ids.unit);
put("/admin/inventory/units/[id]/costs", ids.unit);
put("/admin/inventory/units/[id]/edit", ids.unit);
put("/admin/inventory/units/[id]/history", ids.unit);
put("/admin/inventory/units/[id]/identifiers", ids.unit);
put("/admin/listings/[id]", ids.listing);
put("/admin/listings/[id]/edit", ids.listing);
put("/admin/marketing/notifications/[id]", ids.notification);
put("/admin/orders/[id]", ids.order);
put("/admin/orders/[id]/fulfillment", ids.order);
put("/admin/orders/[id]/history", ids.order);
put("/admin/orders/[id]/payment", ids.order);
put("/admin/orders/cancellations/[id]", ids.cancellation);
put("/admin/packing/[id]", ids.shipment);
put("/admin/parts/[id]", ids.part);
put("/admin/parts/[id]/edit", ids.part);
put("/admin/picking/[id]", ids.shipment);
put("/admin/pickups/[id]", ids.returnReq);
put("/admin/products/[id]", ids.model);
put("/admin/products/[id]/attributes", ids.model);
put("/admin/products/[id]/edit", ids.model);
put("/admin/products/[id]/history", ids.model);
put("/admin/products/[id]/media", ids.model);
put("/admin/products/[id]/variants", ids.model);
put("/admin/products/import/[id]", null);
put("/admin/promotions/[id]", ids.promotion);
put("/admin/promotions/[id]/edit", ids.promotion);
put("/admin/purchases/[id]", ids.purchaseOrder);
put("/admin/purchases/[id]/approve", ids.purchaseOrder);
put("/admin/purchases/[id]/edit", ids.purchaseOrder);
put("/admin/purchases/[id]/receive", ids.purchaseOrder);
put("/admin/receipts/[id]", ids.receipt);
put("/admin/refunds/[id]", ids.refund);
put("/admin/repairs/[id]", ids.repair);
put("/admin/repairs/[id]/costs", ids.repair);
put("/admin/repairs/[id]/diagnosis", ids.repair);
put("/admin/repairs/[id]/parts", ids.repair);
put("/admin/repairs/[id]/review", ids.repair);
put("/admin/replacements/[id]", ids.replacement);
put("/admin/reports/exports/[id]", ids.exportJob);
put("/admin/returns/[id]", ids.returnReq);
put("/admin/returns/[id]/inspection", ids.returnReq);
put("/admin/returns/[id]/intake", ids.returnReq);
put("/admin/returns/[id]/resolution", ids.returnReq);
put("/admin/returns/[id]/review", ids.returnReq);
put("/admin/roles/[id]", ids.role);
put("/admin/service-jobs/[id]", ids.serviceJob);
put("/admin/settings/shipping-rates/[id]", ids.shippingZone);
put("/admin/settings/shipping-zones/[id]", ids.shippingZone);
put("/admin/settings/shipping-zones/[id]/rates/new", ids.shippingZone);
put("/admin/shipments/[id]", ids.shipment);
put("/admin/shipments/[id]/dispatch", ids.shipment);
put("/admin/shipments/[id]/tracking", ids.shipment);
put("/admin/staff/[id]", ids.staffUser);
put("/admin/staff/[id]/edit", ids.staffUser);
put("/admin/supplier-payments/[id]", ids.supplierPayment);
put("/admin/supplier-returns/[id]", ids.supplierReturn);
put("/admin/suppliers/[id]", ids.supplier);
put("/admin/suppliers/[id]/balance", ids.supplier);
put("/admin/suppliers/[id]/edit", ids.supplier);
put("/admin/suppliers/[id]/payments", ids.supplier);
put("/admin/suppliers/[id]/purchases", ids.supplier);
put("/admin/tickets/[id]", ids.ticket);
put("/admin/variants/[id]", ids.variant);
put("/admin/variants/[id]/edit", ids.variant);
put("/admin/warehouses/[id]", ids.warehouse);
put("/admin/warehouses/[id]/bins", ids.warehouse);
put("/admin/warehouses/[id]/edit", ids.warehouse);
put("/admin/warehouses/[id]/stock", ids.warehouse);
put("/admin/warranty/claims/[id]", ids.warrantyClaim);
put("/admin/warranty/claims/[id]/resolution", ids.warrantyClaim);
put("/admin/warranty/claims/[id]/review", ids.warrantyClaim);
put("/admin/warranty/policies/[id]", ids.warrantyPolicy);
put("/blog/[slug]", blogSlug);
put("/blog/category/[slug]", blogCatSlug);
put("/brands/[slug]", brandSlug);
put("/bundles/[slug]", bundleSlug);
put("/categories/[...slug]", categorySlug);
put("/collections/[slug]", collectionSlug);
put("/deals/[slug]", promoCode);
put("/guides/[slug]", blogSlug);
put("/help/[slug]", faqSlug);
put("/products/[slug]", productSlug);

await browser.close();

// Coverage check: every dynamic route in the inventory must have an R entry.
const inv = JSON.parse(fs.readFileSync(path.join(ROOT, "frontend/route-inventory.json"), "utf8"));
const dyn = inv.map((r) => r.route).filter((r) => r.includes("["));
const missing = dyn.filter((r) => !(r in R));
if (missing.length) console.log("WARNING dynamic routes with no resolver entry:", missing.join(", "));

const resolved = Object.values(R).filter(Boolean).length;
const unresolved = Object.entries(R).filter(([, v]) => !v).map(([k]) => k);
fs.writeFileSync(path.join(OUT, "resolved-live.json"),
  JSON.stringify({ resolved: R, ids: Object.fromEntries(Object.entries(ids).filter(([k]) => !k.endsWith("Row"))), meta: { productSlug, categorySlug, brandSlug, bundleSlug, collectionSlug, promoCode, blogSlug, blogCatSlug }, probes: probeLog }, null, 2));
console.log(`resolved ${resolved}/${Object.keys(R).length} dynamic routes`);
console.log("UNRESOLVABLE:", unresolved.join(", "));

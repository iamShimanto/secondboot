// Resolve real ids/slugs for the 135 dynamic routes in frontend/route-inventory.json
// from the live dev DB (read-only psql) + the public catalog API.
// Writes .verify-manual/resolved.json: { "<route template>": "<concrete url>" | null }
// null = unresolvable-id (no seed record). Re-run after any re-seed/enrichment.
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/hatch/workspace/secondboot";
const OUT = path.join(ROOT, ".verify-manual");
fs.mkdirSync(OUT, { recursive: true });

function q(sql) {
  // One psql invocation per call is slow and nested shell quoting breaks
  // camelCase identifiers — instead, batch all id lookups into one SQL
  // file and run it once.
  return null;
}
const QUERIES = [
  ["order", `"Order"`], ["orderPlaced", `"Order"`], ["address", `"Address"`],
  ["ticket", `"Ticket"`], ["refund", `"Refund"`], ["returnReq", `"ReturnRequest"`],
  ["warrantyClaim", `"WarrantyClaim"`], ["customerProfile", `"CustomerProfile"`],
  ["model", `"ProductModel"`], ["variant", `"ProductVariant"`], ["listing", `"ProductListing"`],
  ["unit", `"InventoryUnit"`], ["batch", `"StockBatch"`], ["category", `"Category"`],
  ["brand", `"Brand"`], ["attribute", `"AttributeDefinition"`], ["attributeGroup", `"AttributeGroup"`],
  ["condition", `"ConditionDefinition"`], ["coupon", `"Coupon"`], ["promotion", `"Promotion"`],
  ["supplier", `"Supplier"`], ["purchaseOrder", `"PurchaseOrder"`], ["shipment", `"Shipment"`],
  ["inspection", `"DeviceInspection"`], ["inspectionTemplate", `"InspectionTemplate"`],
  ["auditLog", `"AuditLog"`], ["role", `"Role"`], ["warehouse", `"Warehouse"`],
  ["shippingZone", `"ShippingZone"`], ["blogPost", `"BlogPost"`], ["blogCategory", `"BlogCategory"`],
  ["faq", `"FAQ"`], ["banner", `"Banner"`], ["cmsPage", `"CMSPage"`], ["policyVersion", `"PolicyVersion"`],
  ["codSettlement", `"CODSettlement"`], ["codCollection", `"CODCollection"`], ["payment", `"Payment"`], ["paymentReconciliation", `"PaymentReconciliation"`],
  ["deliveryException", `"DeliveryException"`], ["cancellation", `"CancellationRequest"`],
  ["packing", `"PackingRecord"`], ["picking", `"PickList"`], ["pickup", `"PickupRequest"`],
  ["part", `"Part"`], ["repair", `"RepairJob"`], ["serviceJob", `"ServiceJob"`],
  ["replacement", `"ReplacementAllocation"`], ["exportJob", `"ExportJob"`], ["stockCount", `"StockCount"`],
  ["adjustment", `"StockAdjustment"`], ["transfer", `"Transfer"`], ["reservation", `"StockReservation"`],
  ["supplierPayment", `"SupplierPayment"`], ["supplierReturn", `"SupplierReturn"`],
  ["receipt", `"GoodsReceipt"`], ["creditNote", `"CreditNote"`], ["expense", `"Expense"`],
  ["invoice", `"Invoice"`], ["journal", `"JournalEntry"`], ["notification", `"Notification"`],
  ["providerEvent", `"ProviderEvent"`], ["jobExecution", `"JobExecution"`],
  ["warrantyPolicy", `"WarrantyPolicy"`], ["bundle", `"Bundle"`],
];
const sqlLines = QUERIES.map(([k, t]) =>
  k === "jobExecution"
    ? `SELECT '${k}|' || id FROM ${t} ORDER BY "startedAt" DESC LIMIT 1;`
    : `SELECT '${k}|' || id FROM ${t} ORDER BY "createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'staffUser|' || "userId" FROM "StaffProfile" ORDER BY "createdAt" DESC LIMIT 1;`);
// The CRM /admin/customers/:id endpoint is keyed by USER id, not by the
// CustomerProfile row id — resolve the profile's userId for those routes.
sqlLines.push(`SELECT 'customerUser|' || "userId" FROM "CustomerProfile" ORDER BY "createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'blogSlug|' || slug FROM "BlogPost" ORDER BY "createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'blogCatSlug|' || slug FROM "BlogCategory" ORDER BY "createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'faq|' || id FROM "FAQ" ORDER BY "createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'promoCode|' || code FROM "Promotion" WHERE code IS NOT NULL ORDER BY "createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'address|' || id FROM "Address" ORDER BY "createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'banner|' || id FROM "Banner" ORDER BY "createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'bundleSlug|' || slug FROM "Bundle" ORDER BY "createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'orderPlaced|' || id FROM "Order" WHERE status='PLACED' ORDER BY "createdAt" DESC LIMIT 1;`);
// C2 fixes (2026-11-29): account routes must resolve to records OWNED by the
// seed buyer — the generic latest-row picks records other customers created
// (flows-c2's crawl customer), and the account API 404s those for the seed
// buyer. Picking/packing pages fetch /admin/shipments/:id, so they need the
// SHIPMENT id, not the PickList/PackingRecord row id. The invoice page needs
// an order that actually HAS an invoice (a cancelled order 404s).
sqlLines.push(`SELECT 'order|' || o.id FROM "Order" o JOIN "User" u ON u.id = o."customerId" WHERE u.email='seed-buyer@secondboot.test' ORDER BY o."createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'orderPlacedBuyer|' || o.id FROM "Order" o JOIN "User" u ON u.id = o."customerId" WHERE u.email='seed-buyer@secondboot.test' AND o.status='PLACED' ORDER BY o."createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'address|' || a.id FROM "Address" a JOIN "User" u ON u.id = a."userId" WHERE u.email='seed-buyer@secondboot.test' ORDER BY a."createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'refund|' || r.id FROM "Refund" r JOIN "Payment" p ON p.id = r."paymentId" JOIN "Order" o ON o.id = p."orderId" JOIN "User" u ON u.id = o."customerId" WHERE u.email='seed-buyer@secondboot.test' ORDER BY r."createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'returnReq|' || rr.id FROM "ReturnRequest" rr JOIN "Order" o ON o.id = rr."orderId" JOIN "User" u ON u.id = o."customerId" WHERE u.email='seed-buyer@secondboot.test' ORDER BY rr."createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'ticket|' || t.id FROM "Ticket" t JOIN "User" u ON u.id = t."customerId" WHERE u.email='seed-buyer@secondboot.test' ORDER BY t."createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'invoiceOrder|' || i."orderId" FROM "Invoice" i JOIN "Order" o ON o.id = i."orderId" JOIN "User" u ON u.id = o."customerId" WHERE u.email='seed-buyer@secondboot.test' AND i.status='ISSUED' ORDER BY i."createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'picking|' || "shipmentId" FROM "PickList" ORDER BY "createdAt" DESC LIMIT 1;`);
sqlLines.push(`SELECT 'packing|' || "shipmentId" FROM "PackingRecord" ORDER BY "createdAt" DESC LIMIT 1;`);
// /tmp is world-traversable; the repo dir is not (postgres can't traverse it).
const SQL_FILE = "/tmp/sb-resolve-ids.sql";
fs.writeFileSync(SQL_FILE, sqlLines.join("\n"));
execSync("chmod 644 " + SQL_FILE);
const rawIds = execSync(`su postgres -c "psql -d secondboot -At -f ${SQL_FILE}"`, { encoding: "utf8" });
const ids = {};
for (const line of rawIds.trim().split("\n").filter(Boolean)) {
  const [k, v] = line.split("|");
  if (k && v) ids[k] = v;
}
const one = (sql) => null; // unused now — ids come from the batch query
const all = (sql) => [];
const API_BASE = process.env.SB_API_BASE ?? `http://localhost:${process.env.SB_BACKEND_PORT ?? "4001"}`;
// C2: the old default :4000 is CommerceOS's port in this dev VM — the public
// catalog calls hit the wrong backend and every public slug resolved null.
const api = (p) => {
  try {
    const out = execSync(`curl -s ${API_BASE}/api/v1${p}`, { encoding: "utf8" });
    return JSON.parse(out).data ?? [];
  } catch { return []; }
};
const products = api("/catalog/products");
const categories = api("/catalog/categories");
const brands = api("/catalog/brands");

// --- ids from the DB ---
const slug = (rows, key = "slug") => rows?.[0]?.[key] ?? null;
const productSlug = products?.[0]?.slug ?? null;
const categorySlug = categories?.[0]?.slug ?? null;
const brandSlug = brands?.[0]?.slug ?? null;
const promo = await (async () => {
  try {
    const r = await fetch(`${API_BASE}/api/v1/catalog/promotions`).then((x) => x.json()).catch(() => null);
    return r?.data?.[0] ?? null;
  } catch { return null; }
})();
const blogSlug = ids.blogSlug ?? null;
const blogCatSlug = ids.blogCatSlug ?? null;
const faqSlug = ids.faq ?? null; // FAQ has no slug column — the page accepts the FAQ id
const bundleSlug = ids.bundleSlug ?? null;
const promoCode = ids.promoCode ?? null;
const collections = api("/catalog/collections");
const collectionSlug = collections?.[0]?.slug ?? null;

const R = {};
const put = (route, value) => { R[route] = value ?? null; };
// account
put("/account/addresses/[id]/edit", ids.address);
put("/account/orders/[id]", ids.order);
put("/account/orders/[id]/cancel", ids.orderPlacedBuyer ?? ids.order); // a PLACED order renders the cancel form; a CANCELLED one shows an error state
put("/account/orders/[id]/invoice", ids.invoiceOrder ?? ids.order); // must be an order that HAS an invoice
put("/account/orders/[id]/tracking", ids.order);
put("/account/refunds/[id]", ids.refund);
put("/account/returns/[id]", ids.returnReq);
put("/account/tickets/[id]", ids.ticket);
put("/account/warranty/[id]", ids.warrantyClaim);
// admin — one id per resource; sub-pages share the same parent id
const A = (base, id) => id;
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
put("/admin/cms/blog/[id]/edit", ids.blogPost);
put("/admin/cms/pages/[id]/edit", ids.cmsPage);
put("/admin/cod/collections/[id]", ids.codCollection);
put("/admin/coupons/[id]/edit", ids.coupon);
put("/admin/settings/shipping-zones/[id]/rates/new", ids.shippingZone);
put("/admin/cms/blog/[id]", ids.blogPost);
put("/admin/cms/pages/[id]", ids.cmsPage);
put("/admin/cms/pages/[id]/preview", ids.cmsPage);
put("/admin/cms/policies/[id]", ids.policyVersion);
put("/admin/cod/settlements/[id]", ids.codSettlement);
put("/admin/conditions/[id]", ids.condition);
put("/admin/coupons/[id]", ids.coupon);
put("/admin/coupons/[id]/redemptions", ids.coupon);
put("/admin/customers/[id]", ids.customerUser);
put("/admin/customers/[id]/claims", ids.customerUser);
put("/admin/customers/[id]/notes", ids.customerUser);
put("/admin/customers/[id]/orders", ids.customerUser);
put("/admin/delivery-exceptions/[id]", ids.shipment); // parent id: page fetches /admin/shipments/:id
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
put("/admin/integrations/[provider]", "sslcommerz"); // provider slug; may 404 if no config — crawler records it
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
put("/admin/packing/[id]", ids.packing);
put("/admin/parts/[id]", ids.part);
put("/admin/parts/[id]/edit", ids.part);
put("/admin/picking/[id]", ids.picking);
put("/admin/pickups/[id]", ids.returnReq); // parent id: page fetches /admin/returns/:id
put("/admin/products/[id]", ids.model);
put("/admin/products/[id]/attributes", ids.model);
put("/admin/products/[id]/edit", ids.model);
put("/admin/products/[id]/history", ids.model);
put("/admin/products/[id]/media", ids.model);
put("/admin/products/[id]/variants", ids.model);
put("/admin/products/import/[id]", null); // no import-job model exists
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
// public slugs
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

const resolved = Object.values(R).filter(Boolean).length;
const unresolved = Object.entries(R).filter(([, v]) => !v).map(([k]) => k);
fs.writeFileSync(path.join(OUT, "resolved.json"), JSON.stringify({ resolved: R, ids, meta: { productSlug, categorySlug, brandSlug } }, null, 2));
console.log(`resolved ${resolved}/${Object.keys(R).length} dynamic routes`);
console.log("UNRESOLVABLE:", unresolved.join(", "));

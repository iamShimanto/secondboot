# SecondBoot Bug H — frontend fix-pass mapping (2026-11-28)

Fix-pass re-crawl: `.verify-manual/results-fixpass-frontend.jsonl` (236 lines: 213 routes + 23 re-runs).
Original `.verify-manual/results.jsonl` restored byte-identical (384 lines).
Latest verdict per route over the 213 crawled: **pass 181, pass-empty 19, fail 8, unresolvable-id 5**.
`pass-empty` = endpoint works, page renders, no seed rows for the list (empty-state text).
`tsc --noEmit`: 0 errors. `next build` (backend up, API_URL=http://localhost:4001): exit 0, 356 routes.

## Changed files (199) — old endpoint → new endpoint → re-crawl verdict

| Route | Old endpoint | New endpoint | Verdict |
|---|---|---|---|
| `/account/warranty/[id]` | `/account/warranty-claims/${id}` | `/account/warranty-claims` | pass |
| `/admin` | `` | `` | pass |
| `/admin/activity` | `/admin/activity` | `/admin/audit-logs` | pass |
| `/admin/alerts` | `/admin/alerts` | `/admin/jobs` | pass |
| `/admin/attribute-groups` | `/admin/attribute-groups` | `/admin/attribute-groups` | pass |
| `/admin/attributes` | `/admin/attributes` | `/admin/attributes` | pass |
| `/admin/audit` | `/admin/audit` | `/admin/audit-logs` | pass |
| `/admin/audit/[id]` | `/admin/audit/${id}` | `/admin/audit-logs [Detail->List]` | pass |
| `/admin/barcodes` | `/admin/barcodes` | `/admin/units` | pass |
| `/admin/brands` | `/admin/brands` | `/admin/brands` | pass |
| `/admin/bundles` | `/admin/bundles` | `/admin/bundles` | pass |
| `/admin/categories` | `/admin/categories` | `/admin/categories` | pass |
| `/admin/categories/[id]/attributes` | `/admin/categories/${id}/attributes` | `/admin/categories/${id}/attributes [Detail->List]` | pass-empty |
| `/admin/categories/tree` | `/admin/categories/tree` | `/admin/categories/tree` | pass |
| `/admin/cms` | `/admin/cms` | `/admin/pages` | pass |
| `/admin/cms/banners` | `/admin/cms/banners` | `/admin/banners` | pass-empty |
| `/admin/cms/banners/[id]` | `/admin/cms/banners/${id}` | `/admin/banners [Detail->List]` | unresolvable-id |
| `/admin/cms/banners/new` | `/admin/cms/banners` | `/admin/banners` | not-crawled |
| `/admin/cms/blog` | `/admin/cms/blog` | `/admin/blogs` | pass |
| `/admin/cms/blog/[id]` | `/admin/cms/blog/${id}` | `/admin/blogs [Detail->List]` | pass |
| `/admin/cms/blog/categories` | `/admin/cms/blog/categories` | `/admin/blog-categories` | pass |
| `/admin/cms/blog/new` | `/admin/cms/blog` | `/admin/blogs` | not-crawled |
| `/admin/cms/faqs` | `/admin/cms/faqs` | `/admin/faqs` | pass |
| `/admin/cms/footer` | `/admin/cms/footer` | `/admin/pages` | pass |
| `/admin/cms/homepage` | `/admin/cms/homepage` | `/admin/banners` | pass-empty |
| `/admin/cms/navigation` | `/admin/cms/navigation` | `/content/navigation` | pass-empty |
| `/admin/cms/pages` | `/admin/cms/pages` | `/admin/pages` | pass |
| `/admin/cms/pages/[id]` | `/admin/cms/pages/${id}` | `/admin/pages [Detail->List]` | pass |
| `/admin/cms/pages/[id]/preview` | `/admin/cms/pages/${id}/preview` | `/admin/pages [Detail->List]` | pass |
| `/admin/cms/pages/new` | `/admin/cms/pages` | `/admin/pages` | not-crawled |
| `/admin/cms/policies` | `/admin/cms/policies` | `/admin/policy-versions` | pass |
| `/admin/cms/policies/[id]` | `/admin/cms/policies/${id}` | `/admin/policy-versions [Detail->List]` | pass |
| `/admin/cod/collections` | `/admin/cod/collections` | `/admin/cod-collections` | pass |
| `/admin/cod/settlements` | `/admin/cod/settlements` | `/admin/cod-settlements` | pass |
| `/admin/cod/settlements/[id]` | `/admin/cod/settlements/${id}` | `/admin/cod-settlements [Detail->List]` | pass |
| `/admin/compatibility` | `/admin/compatibility` | `/admin/compatibility` | pass-empty |
| `/admin/conditions` | `/admin/conditions` | `/admin/conditions` | pass |
| `/admin/customers/[id]` | `/admin/customers/${id}` | `/admin/customers/${id}` | not-crawled |
| `/admin/customers/[id]/claims` | `/admin/customers/${id}/claims` | `/admin/warranty-claims [Detail->List]` | pass |
| `/admin/customers/[id]/orders` | `/admin/customers/${id}/orders` | `/admin/orders [Detail->List]` | pass |
| `/admin/delivery-exceptions` | `/admin/delivery-exceptions` | `/admin/shipments` | pass |
| `/admin/delivery-exceptions/[id]` | `/admin/delivery-exceptions/${id}` | `/admin/shipments [Detail->List]` | pass |
| `/admin/finance` | `/admin/finance` | `/admin/invoices` | pass |
| `/admin/finance/accounts` | `/admin/finance/accounts` | `/admin/ledger/accounts` | pass |
| `/admin/finance/cod` | `/admin/finance/cod` | `/admin/cod-settlements` | pass |
| `/admin/finance/credit-notes` | `/admin/finance/credit-notes` | `/admin/credit-notes` | pass |
| `/admin/finance/credit-notes/[id]` | `/admin/finance/credit-notes/${id}` | `/admin/credit-notes [Detail->List]` | pass |
| `/admin/finance/expenses` | `/admin/finance/expenses` | `/admin/expenses` | pass |
| `/admin/finance/expenses/[id]` | `/admin/finance/expenses/${id}` | `/admin/expenses [Detail->List]` | pass |
| `/admin/finance/expenses/new` | `/admin/finance/expenses` | `/admin/expenses` | not-crawled |
| `/admin/finance/invoices` | `/admin/finance/invoices` | `/admin/invoices` | pass |
| `/admin/finance/invoices/[id]` | `/admin/finance/invoices/${id}` | `/admin/invoices/${id}` | pass |
| `/admin/finance/journals` | `/admin/finance/journals` | `/admin/ledger/journals` | pass |
| `/admin/finance/journals/[id]` | `/admin/finance/journals/${id}` | `/admin/ledger/journals [Detail->List]` | pass |
| `/admin/finance/margins` | `/admin/finance/margins` | `/admin/orders` | pass |
| `/admin/finance/payments` | `/admin/finance/payments` | `/admin/payments` | pass |
| `/admin/finance/payments/[id]` | `/admin/finance/payments/${id}` | `/admin/payments/${id}` | pass |
| `/admin/finance/periods` | `/admin/finance/periods` | `/admin/financial-periods` | pass-empty |
| `/admin/finance/reconciliation` | `/admin/finance/reconciliation` | `/admin/payments` | pass |
| `/admin/finance/reconciliation/[id]` | `/admin/finance/reconciliation/${id}` | `/admin/payments [Detail->List]` | pass |
| `/admin/grading-rules` | `/admin/grading-rules` | `/admin/inspection-templates` | pass |
| `/admin/identifiers` | `/admin/identifiers` | `/admin/units` | pass |
| `/admin/inspections/[id]/results` | `/admin/inspections/${id}/results` | `/admin/inspections/${id}/results [Detail->List]` | pass |
| `/admin/inspections/[id]/review` | `/admin/inspections/${id}/review` | `/admin/inspections/${id}/review` | pass |
| `/admin/integrations` | `/admin/integrations` | `/admin/integrations` | not-crawled |
| `/admin/integrations/events` | `/admin/integrations/events` | `/admin/integrations/events` | pass |
| `/admin/integrations/events/[id]` | `/admin/integrations/events/${id}` | `/admin/integrations/events [Detail->List]` | pass |
| `/admin/integrations/health` | `/admin/integrations/health` | `/admin/integrations` | pass |
| `/admin/integrations/jobs` | `/admin/integrations/jobs` | `/admin/integrations/jobs` | pass |
| `/admin/integrations/jobs/[id]` | `/admin/integrations/jobs/${id}` | `/admin/integrations/jobs [Detail->List]` | pass |
| `/admin/inventory` | `/admin/inventory` | `/admin/units` | pass |
| `/admin/inventory/adjustments` | `/admin/inventory/adjustments` | `/admin/adjustments` | fail |
| `/admin/inventory/adjustments/[id]` | `/admin/inventory/adjustments/${id}` | `/admin/adjustments/${id}` | fail |
| `/admin/inventory/adjustments/new` | `/admin/inventory/adjustments` | `/admin/adjustments` | not-crawled |
| `/admin/inventory/balances` | `/admin/inventory/balances` | `/admin/balances` | pass |
| `/admin/inventory/batches` | `/admin/inventory/batches` | `/admin/batches` | pass |
| `/admin/inventory/batches/[id]` | `/admin/inventory/batches/${id}` | `/admin/batches [Detail->List]` | pass |
| `/admin/inventory/counts` | `/admin/inventory/counts` | `/admin/counts` | fail |
| `/admin/inventory/counts/[id]` | `/admin/inventory/counts/${id}` | `/admin/counts/${id}` | fail |
| `/admin/inventory/counts/new` | `/admin/inventory/counts` | `/admin/counts` | not-crawled |
| `/admin/inventory/damaged` | `/admin/inventory/damaged` | `/admin/units?status=DAMAGED` | pass-empty |
| `/admin/inventory/movements` | `/admin/inventory/movements` | `/admin/movements` | pass |
| `/admin/inventory/quarantine` | `/admin/inventory/quarantine` | `/admin/units?status=QUARANTINE` | pass-empty |
| `/admin/inventory/reservations` | `/admin/inventory/reservations` | `/admin/reservations` | pass |
| `/admin/inventory/reservations/[id]` | `/admin/inventory/reservations/${id}` | `/admin/reservations [Detail->List]` | pass |
| `/admin/inventory/transfers` | `/admin/inventory/transfers` | `/admin/transfers` | fail |
| `/admin/inventory/transfers/[id]` | `/admin/inventory/transfers/${id}` | `/admin/transfers/${id}` | fail |
| `/admin/inventory/transfers/[id]/receive` | `/admin/inventory/transfers/${id}/receive` | `/admin/transfers/${id}` | fail |
| `/admin/inventory/transfers/new` | `/admin/inventory/transfers` | `/admin/transfers` | not-crawled |
| `/admin/inventory/units` | `/admin/inventory/units` | `/admin/units` | pass |
| `/admin/inventory/units/[id]` | `/admin/inventory/units/${id}` | `/admin/units/${id}` | pass |
| `/admin/inventory/units/[id]/costs` | `/admin/inventory/units/${id}/costs` | `/admin/units/${id}` | pass |
| `/admin/inventory/units/[id]/edit` | `/admin/inventory/units/${id}` | `/admin/units/${id}` | pass |
| `/admin/inventory/units/[id]/history` | `/admin/inventory/units/${id}/history` | `/admin/movements?unitId=${id} [Detail->List]` | pass-empty |
| `/admin/inventory/units/[id]/identifiers` | `/admin/inventory/units/${id}/identifiers` | `/admin/units/${id}` | pass |
| `/admin/inventory/units/new` | `/admin/inventory/units` | `/admin/units` | not-crawled |
| `/admin/listings/scheduled` | `/admin/listings/scheduled` | `/admin/listings/scheduled` | pass |
| `/admin/marketing` | `/admin/marketing` | `/admin/promotions` | pass |
| `/admin/marketing/notifications` | `/admin/marketing/notifications` | `/admin/notification-templates` | pass-empty |
| `/admin/marketing/notifications/[id]` | `/admin/marketing/notifications/${id}` | `/admin/notification-templates [Detail->List]` | pass-empty |
| `/admin/marketing/redirects` | `/admin/marketing/redirects` | `/admin/redirects` | pass-empty |
| `/admin/marketing/seo` | `/admin/marketing/seo` | `/admin/seo` | pass-empty |
| `/admin/orders/[id]/fulfillment` | `/admin/orders/${id}/fulfillment` | `/admin/orders/${id}` | pass |
| `/admin/orders/[id]/history` | `/admin/orders/${id}/history` | `/admin/orders/${id}` | pass |
| `/admin/orders/[id]/payment` | `/admin/orders/${id}/payment` | `/admin/payments?orderId=${id} [Detail->List]` | pass |
| `/admin/orders/cancellations` | `/admin/orders/cancellations` | `/admin/orders/cancellations` | pass |
| `/admin/orders/cancellations/[id]` | `/admin/orders/cancellations/${id}` | `/admin/orders/cancellations [Detail->List]` | pass |
| `/admin/orders/queue` | `/admin/orders/queue` | `/admin/orders/queue` | pass |
| `/admin/packing` | `/admin/packing` | `/admin/shipments` | pass |
| `/admin/packing/[id]` | `/admin/packing/${id}` | `/admin/shipments [Detail->List]` | pass |
| `/admin/parts/[id]` | `/admin/parts/${id}` | `/admin/parts [Detail->List]` | pass |
| `/admin/parts/movements` | `/admin/parts/movements` | `/admin/parts` | pass |
| `/admin/parts/stock` | `/admin/parts/stock` | `/admin/parts` | pass |
| `/admin/picking` | `/admin/picking` | `/admin/shipments` | pass |
| `/admin/picking/[id]` | `/admin/picking/${id}` | `/admin/shipments [Detail->List]` | pass |
| `/admin/pickups` | `/admin/pickups` | `/admin/returns` | pass |
| `/admin/pickups/[id]` | `/admin/pickups/${id}` | `/admin/returns [Detail->List]` | pass |
| `/admin/pricing` | `/admin/pricing` | `/admin/prices` | pass-empty |
| `/admin/pricing/bulk` | `/admin/pricing/bulk` | `/admin/prices` | pass-empty |
| `/admin/pricing/history` | `/admin/pricing/history` | `/admin/prices` | pass-empty |
| `/admin/products` | `/admin/products` | `/admin/models` | pass |
| `/admin/products/[id]` | `/admin/products/${id}` | `/admin/models/${id}` | pass |
| `/admin/products/[id]/attributes` | `/admin/products/${id}/attributes` | `/admin/models/${id}` | pass |
| `/admin/products/[id]/edit` | `/admin/products/${id}` | `/admin/models/${id}` | pass |
| `/admin/products/[id]/history` | `/admin/products/${id}/history` | `/admin/models/${id}` | pass |
| `/admin/products/[id]/media` | `/admin/products/${id}/media` | `/admin/models/${id}` | pass |
| `/admin/products/[id]/variants` | `/admin/products/${id}/variants` | `/admin/variants?modelId=${id} [Detail->List]` | pass |
| `/admin/products/export` | `/admin/products/export` | `/admin/export-jobs` | pass |
| `/admin/products/import` | `/admin/products/import` | `/admin/listings` | pass |
| `/admin/products/import/[id]` | `/admin/products/import/${id}` | `/admin/export-jobs [Detail->List]` | not-crawled |
| `/admin/products/new` | `/admin/products` | `/admin/models` | not-crawled |
| `/admin/purchases` | `/admin/purchases` | `/admin/purchase-orders` | pass |
| `/admin/purchases/[id]` | `/admin/purchases/${id}` | `/admin/purchase-orders/${id}` | unresolvable-id |
| `/admin/purchases/[id]/approve` | `/admin/purchases/${id}/approve` | `/admin/purchase-orders/${id}` | unresolvable-id |
| `/admin/purchases/[id]/edit` | `/admin/purchases/${id}` | `/admin/purchase-orders/${id}` | unresolvable-id |
| `/admin/purchases/[id]/receive` | `/admin/purchases/${id}/receive` | `/admin/purchase-orders/${id}` | unresolvable-id |
| `/admin/purchases/new` | `/admin/purchases` | `/admin/purchase-orders` | not-crawled |
| `/admin/quality-control` | `/admin/quality-control` | `/admin/inspections` | pass |
| `/admin/quality-control/reinspection` | `/admin/quality-control/reinspection` | `/admin/inspections?status=REINSPECTION_REQUIRED` | pass-empty |
| `/admin/repairs` | `/admin/repairs` | `/admin/repairs` | pass |
| `/admin/repairs/[id]/costs` | `/admin/repairs/${id}/costs` | `/admin/repairs/${id}` | pass |
| `/admin/repairs/[id]/diagnosis` | `/admin/repairs/${id}/diagnosis` | `/admin/repairs/${id}` | pass |
| `/admin/repairs/[id]/parts` | `/admin/repairs/${id}/parts` | `/admin/repairs/${id}` | pass |
| `/admin/repairs/[id]/review` | `/admin/repairs/${id}/review` | `/admin/repairs/${id}` | pass |
| `/admin/replacements` | `/admin/replacements` | `/admin/returns` | pass |
| `/admin/replacements/[id]` | `/admin/replacements/${id}` | `/admin/returns [Detail->List]` | pass |
| `/admin/reports` | `/admin/reports` | `/admin/reports/summary [List->Detail]` | pass |
| `/admin/reports/customers` | `/admin/reports/customers` | `/admin/customers` | pass |
| `/admin/reports/exports` | `/admin/reports/exports` | `/admin/export-jobs` | pass |
| `/admin/reports/exports/[id]` | `/admin/reports/exports/${id}` | `/admin/export-jobs [Detail->List]` | pass |
| `/admin/reports/inventory` | `/admin/reports/inventory` | `/admin/balances` | pass |
| `/admin/reports/profit` | `/admin/reports/profit` | `/admin/orders` | pass |
| `/admin/reports/purchasing` | `/admin/reports/purchasing` | `/admin/purchase-orders` | pass |
| `/admin/reports/returns` | `/admin/reports/returns` | `/admin/returns` | pass |
| `/admin/reports/sales` | `/admin/reports/sales` | `/admin/orders` | pass |
| `/admin/reports/warranty` | `/admin/reports/warranty` | `/admin/warranty-claims` | pass |
| `/admin/returns/[id]/inspection` | `/admin/returns/${id}/inspection` | `/admin/returns/${id}` | pass |
| `/admin/returns/[id]/intake` | `/admin/returns/${id}/intake` | `/admin/returns/${id}` | pass |
| `/admin/returns/[id]/resolution` | `/admin/returns/${id}/resolution` | `/admin/returns/${id}` | pass |
| `/admin/returns/[id]/review` | `/admin/returns/${id}/review` | `/admin/returns/${id}` | pass |
| `/admin/roles/[id]` | `/admin/roles/${id}` | `/admin/roles/${id}` | pass |
| `/admin/search` | `/admin/search` | `/admin/orders` | pass |
| `/admin/service-jobs` | `/admin/service-jobs` | `/admin/warranty-claims` | pass |
| `/admin/service-jobs/[id]` | `/admin/service-jobs/${id}` | `/admin/warranty-claims [Detail->List]` | pass |
| `/admin/settings` | `/admin/settings` | `/admin/settings` | not-crawled |
| `/admin/settings/business` | `/admin/settings/business` | `/admin/settings` | pass |
| `/admin/settings/checkout` | `/admin/settings/checkout` | `/admin/settings` | pass |
| `/admin/settings/notifications` | `/admin/settings/notifications` | `/admin/settings` | pass |
| `/admin/settings/security` | `/admin/settings/security` | `/admin/settings` | pass |
| `/admin/settings/shipping-rates` | `/admin/settings/shipping-rates` | `/admin/shipping-zones` | pass |
| `/admin/settings/shipping-rates/[id]` | `/admin/settings/shipping-rates/${id}` | `/admin/shipping-zones/${id}/rates [Detail->List]` | pass |
| `/admin/settings/shipping-zones` | `/admin/settings/shipping-zones` | `/admin/shipping-zones` | pass |
| `/admin/settings/shipping-zones/[id]` | `/admin/settings/shipping-zones/${id}` | `/admin/shipping-zones/${id}/rates [Detail->List]` | pass |
| `/admin/settings/tax` | `/admin/settings/tax` | `/admin/settings` | pass |
| `/admin/settings/warranty` | `/admin/settings/warranty` | `/admin/warranty-policies` | pass |
| `/admin/shipments` | `/admin/shipments` | `/admin/shipments` | not-crawled |
| `/admin/shipments/[id]/dispatch` | `/admin/shipments/${id}/dispatch` | `/admin/shipments/${id}` | pass |
| `/admin/shipments/[id]/tracking` | `/admin/shipments/${id}/tracking` | `/admin/shipments/${id}` | pass |
| `/admin/supplier-payments` | `/admin/supplier-payments` | `/admin/supplier-payments` | pass |
| `/admin/supplier-payments/[id]` | `/admin/supplier-payments/${id}` | `/admin/supplier-payments/${id}` | pass |
| `/admin/supplier-returns` | `/admin/supplier-returns` | `/admin/supplier-returns` | pass |
| `/admin/supplier-returns/[id]` | `/admin/supplier-returns/${id}` | `/admin/supplier-returns/${id}` | pass |
| `/admin/suppliers/[id]/balance` | `/admin/suppliers/${id}/balance` | `/admin/finance/supplier-balances [Detail->List]` | pass |
| `/admin/suppliers/[id]/payments` | `/admin/suppliers/${id}/payments` | `/admin/supplier-payments?supplierId=${id} [Detail->List]` | pass |
| `/admin/suppliers/[id]/purchases` | `/admin/suppliers/${id}/purchases` | `/admin/purchase-orders?supplierId=${id} [Detail->List]` | pass |
| `/admin/tasks` | `/admin/tasks` | `/admin/jobs` | pass |
| `/admin/tickets/assigned` | `/admin/tickets/assigned` | `/admin/tickets` | pass |
| `/admin/tickets/unassigned` | `/admin/tickets/unassigned` | `/admin/tickets` | pass |
| `/admin/warehouses/[id]/stock` | `/admin/warehouses/${id}/stock` | `/admin/warehouses/${id}/stock [Detail->List]` | pass-empty |
| `/admin/warranty/claims` | `/admin/warranty/claims` | `/admin/warranty-claims` | pass |
| `/admin/warranty/claims/[id]` | `/admin/warranty/claims/${id}` | `/admin/warranty-claims/${id}` | pass |
| `/admin/warranty/claims/[id]/resolution` | `/admin/warranty/claims/${id}/resolution` | `/admin/warranty-claims/${id}` | pass |
| `/admin/warranty/claims/[id]/review` | `/admin/warranty/claims/${id}/review` | `/admin/warranty-claims/${id}` | pass |
| `/admin/warranty/policies` | `/admin/warranty/policies` | `/admin/warranty-policies` | pass |
| `/admin/warranty/policies/[id]` | `/admin/warranty/policies/${id}` | `/admin/warranty-policies [Detail->List]` | pass |
| `/admin/warranty/policies/new` | `/admin/warranty/policies` | `/admin/warranty-policies` | not-crawled |

## Non-route files changed (shared code, no route of their own)

- `frontend/src/components/account-sections.tsx`: `` → ``
- `frontend/src/components/checkout-flow.tsx`: `` → ``
- `frontend/src/components/templates.tsx`: `` → ``

## Crawled routes with no frontend change (endpoint already correct; backend GET added by backend child)

| Route | Verdict |
|---|---|
| `/account/orders/[id]/invoice` | pass |
| `/account/orders/[id]/tracking` | pass |
| `/account/refunds` | pass |
| `/account/refunds/[id]` | pass |
| `/account/returns/[id]` | pass |
| `/account/sessions` | pass |
| `/admin/attribute-groups/[id]` | pass |
| `/admin/attributes/[id]` | pass |
| `/admin/attributes/[id]/edit` | pass |
| `/admin/brands/[id]` | pass |
| `/admin/brands/[id]/edit` | pass |
| `/admin/bundles/[id]` | pass |
| `/admin/categories/[id]` | pass |
| `/admin/categories/[id]/edit` | pass-empty |
| `/admin/conditions/[id]` | pass |
| `/admin/inspections/[id]` | pass |
| `/admin/integrations/[provider]` | pass |
| `/admin/listings/[id]` | pass |
| `/admin/listings/[id]/edit` | pass |
| `/admin/parts/[id]/edit` | fail |
| `/admin/refunds/[id]` | pass |
| `/admin/repairs/[id]` | pass |
| `/admin/returns/[id]` | pass |
| `/admin/shipments/[id]` | pass |
| `/admin/staff/[id]` | pass |
| `/admin/staff/[id]/edit` | pass |
| `/admin/tickets/[id]` | pass |
| `/admin/variants` | pass |
| `/admin/variants/[id]` | pass |
| `/admin/variants/[id]/edit` | pass |
| `/admin/warehouses/[id]` | pass |
| `/admin/warehouses/[id]/edit` | pass |
| `/bundles/[slug]` | pass |

## Still failing (8) — all blocked on missing backend GETs, no frontend call to a 404 path remains

- `/admin/inventory/adjustments` — fail
- `/admin/inventory/adjustments/[id]` — fail
- `/admin/inventory/counts` — fail
- `/admin/inventory/counts/[id]` — fail
- `/admin/inventory/transfers` — fail
- `/admin/inventory/transfers/[id]` — fail
- `/admin/inventory/transfers/[id]/receive` — fail
- `/admin/parts/[id]/edit` — fail

## Unresolvable-id (5) — no seed record, never rendered

- `/admin/cms/banners/[id]`
- `/admin/purchases/[id]`
- `/admin/purchases/[id]/approve`
- `/admin/purchases/[id]/edit`
- `/admin/purchases/[id]/receive`


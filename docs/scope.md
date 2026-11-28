# SecondBoot — Frontend scope (route inventory)

Machine-readable: `frontend/route-inventory.json`. Generated from actual files.

| route | template | role | api |
|---|---|---|---|
| `/about` | generated-template | public | `—` |
| `/accessibility` | generated-template | public | `—` |
| `/account/addresses/[id]/edit` | generated-template | customer | `—` |
| `/account/addresses/new` | generated-template | customer | `—` |
| `/account/addresses` | generated-template | customer | `/account/addresses` |
| `/account/notifications` | generated-template | customer | `—` |
| `/account/orders/[id]/cancel` | generated-template | customer | `/account/orders/cancel` |
| `/account/orders/[id]/invoice` | generated-template | customer | `/account/orders/${id}/invoice` |
| `/account/orders/[id]` | generated-template | customer | `/account/orders/${id}` |
| `/account/orders/[id]/tracking` | generated-template | customer | `/account/orders/${id}/tracking` |
| `/account/orders` | generated-template | customer | `/account/orders` |
| `/account` | generated-template | customer | `—` |
| `/account/preferences` | generated-template | customer | `—` |
| `/account/privacy` | generated-template | customer | `—` |
| `/account/profile` | generated-template | customer | `—` |
| `/account/recently-viewed` | generated-template | customer | `—` |
| `/account/refunds/[id]` | generated-template | customer | `/account/refunds/${id}` |
| `/account/refunds` | generated-template | customer | `/account/refunds` |
| `/account/returns/[id]` | generated-template | customer | `/account/returns/${id}` |
| `/account/returns/new` | generated-template | customer | `/account/returns` |
| `/account/returns` | generated-template | customer | `/account/returns` |
| `/account/security` | generated-template | customer | `—` |
| `/account/sessions` | generated-template | customer | `—` |
| `/account/tickets/[id]` | generated-template | customer | `/account/tickets/${id}` |
| `/account/tickets/new` | generated-template | customer | `/account/tickets` |
| `/account/tickets` | generated-template | customer | `/account/tickets` |
| `/account/warranty/[id]` | generated-template | customer | `/account/warranty-claims/${id}` |
| `/account/warranty/new` | generated-template | customer | `/account/warranty-claims` |
| `/account/warranty` | generated-template | customer | `/account/warranty-claims` |
| `/account/wishlist` | generated-template | customer | `—` |
| `/admin/activity` | generated-template | admin | `/admin/activity` |
| `/admin/alerts` | generated-template | admin | `/admin/alerts` |
| `/admin/attribute-groups/[id]` | generated-template | admin | `/admin/attribute-groups/${id}` |
| `/admin/attribute-groups` | generated-template | admin | `/admin/attribute-groups` |
| `/admin/attributes/[id]/edit` | generated-template | admin | `/admin/attributes/${id}` |
| `/admin/attributes/[id]` | generated-template | admin | `/admin/attributes/${id}` |
| `/admin/attributes/new` | generated-template | admin | `/admin/attributes` |
| `/admin/attributes` | generated-template | admin | `/admin/attributes` |
| `/admin/audit/[id]` | generated-template | admin | `/admin/audit/${id}` |
| `/admin/audit` | generated-template | admin | `/admin/audit` |
| `/admin/barcodes` | generated-template | admin | `/admin/barcodes` |
| `/admin/brands/[id]/edit` | generated-template | admin | `/admin/brands/${id}` |
| `/admin/brands/[id]` | generated-template | admin | `/admin/brands/${id}` |
| `/admin/brands/new` | generated-template | admin | `/admin/brands` |
| `/admin/brands` | generated-template | admin | `/admin/brands` |
| `/admin/bundles/[id]` | generated-template | admin | `/admin/bundles/${id}` |
| `/admin/bundles/new` | generated-template | admin | `/admin/bundles` |
| `/admin/bundles` | generated-template | admin | `/admin/bundles` |
| `/admin/categories/[id]/attributes` | generated-template | admin | `/admin/categories/${id}/attributes` |
| `/admin/categories/[id]/edit` | generated-template | admin | `/admin/categories/${id}` |
| `/admin/categories/[id]` | generated-template | admin | `/admin/categories/${id}` |
| `/admin/categories/new` | generated-template | admin | `/admin/categories` |
| `/admin/categories` | generated-template | admin | `/admin/categories` |
| `/admin/categories/tree` | generated-template | admin | `/admin/categories/tree` |
| `/admin/cms/banners/[id]` | generated-template | admin | `/admin/cms/banners/${id}` |
| `/admin/cms/banners/new` | generated-template | admin | `/admin/cms/banners` |
| `/admin/cms/banners` | generated-template | admin | `/admin/cms/banners` |
| `/admin/cms/blog/[id]` | generated-template | admin | `/admin/cms/blog/${id}` |
| `/admin/cms/blog/categories` | generated-template | admin | `/admin/cms/blog/categories` |
| `/admin/cms/blog/new` | generated-template | admin | `/admin/cms/blog` |
| `/admin/cms/blog` | generated-template | admin | `/admin/cms/blog` |
| `/admin/cms/faqs` | generated-template | admin | `/admin/cms/faqs` |
| `/admin/cms/footer` | generated-template | admin | `/admin/cms/footer` |
| `/admin/cms/homepage` | generated-template | admin | `/admin/cms/homepage` |
| `/admin/cms/navigation` | generated-template | admin | `/admin/cms/navigation` |
| `/admin/cms` | generated-template | admin | `/admin/cms` |
| `/admin/cmss/[id]` | generated-template | admin | `/admin/cms/pages/${id}` |
| `/admin/cmss/[id]/preview` | generated-template | admin | `/admin/cms/pages/${id}/preview` |
| `/admin/cmss/new` | generated-template | admin | `/admin/cms/pages` |
| `/admin/cmss` | generated-template | admin | `/admin/cms/pages` |
| `/admin/cms/policies/[id]` | generated-template | admin | `/admin/cms/policies/${id}` |
| `/admin/cms/policies` | generated-template | admin | `/admin/cms/policies` |
| `/admin/cod/collections` | generated-template | admin | `/admin/cod/collections` |
| `/admin/cod/settlements/[id]` | generated-template | admin | `/admin/cod/settlements/${id}; /admin/cod/settlements/${id}/reconcile` |
| `/admin/cod/settlements` | generated-template | admin | `/admin/cod/settlements` |
| `/admin/compatibility` | generated-template | admin | `/admin/compatibility` |
| `/admin/conditions/[id]` | generated-template | admin | `/admin/conditions/${id}` |
| `/admin/conditions` | generated-template | admin | `/admin/conditions` |
| `/admin/coupons/[id]` | generated-template | admin | `/admin/coupons/${id}` |
| `/admin/coupons/[id]/redemptions` | generated-template | admin | `/admin/coupons/${id}/redemptions` |
| `/admin/coupons/new` | generated-template | admin | `/admin/coupons` |
| `/admin/coupons` | generated-template | admin | `/admin/coupons` |
| `/admin/customers/[id]/claims` | generated-template | admin | `/admin/customers/${id}/claims; /admin/customers/${id}/claims/suspend` |
| `/admin/customers/[id]/notes` | generated-template | admin | `/admin/customers/${id}/notes; /admin/customers/${id}/notes/suspend` |
| `/admin/customers/[id]/orders` | generated-template | admin | `/admin/customers/${id}/orders; /admin/customers/${id}/orders/suspend` |
| `/admin/customers/[id]` | generated-template | admin | `/admin/customers/${id}; /admin/customers/${id}/suspend` |
| `/admin/customers` | generated-template | admin | `/admin/customers` |
| `/admin/delivery-exceptions/[id]` | generated-template | admin | `/admin/delivery-exceptions/${id}` |
| `/admin/delivery-exceptions` | generated-template | admin | `/admin/delivery-exceptions` |
| `/admin/finance/accounts` | generated-template | admin | `/admin/finance/accounts` |
| `/admin/finance/cod` | generated-template | admin | `/admin/finance/cod` |
| `/admin/finance/credit-notes/[id]` | generated-template | admin | `/admin/finance/credit-notes/${id}` |
| `/admin/finance/credit-notes` | generated-template | admin | `/admin/finance/credit-notes` |
| `/admin/finance/expenses/[id]` | generated-template | admin | `/admin/finance/expenses/${id}` |
| `/admin/finance/expenses/new` | generated-template | admin | `/admin/finance/expenses` |
| `/admin/finance/expenses` | generated-template | admin | `/admin/finance/expenses` |
| `/admin/finance/invoices/[id]` | generated-template | admin | `/admin/finance/invoices/${id}` |
| `/admin/finance/invoices` | generated-template | admin | `/admin/finance/invoices` |
| `/admin/finance/journals/[id]` | generated-template | admin | `/admin/finance/journals/${id}` |
| `/admin/finance/journals` | generated-template | admin | `/admin/finance/journals` |
| `/admin/finance/margins` | generated-template | admin | `/admin/finance/margins` |
| `/admin/finance` | generated-template | admin | `/admin/finance` |
| `/admin/finance/payments/[id]` | generated-template | admin | `/admin/finance/payments/${id}` |
| `/admin/finance/payments` | generated-template | admin | `/admin/finance/payments` |
| `/admin/finance/periods` | generated-template | admin | `/admin/finance/periods` |
| `/admin/finance/reconciliation/[id]` | generated-template | admin | `/admin/finance/reconciliation/${id}` |
| `/admin/finance/reconciliation` | generated-template | admin | `/admin/finance/reconciliation` |
| `/admin/finance/supplier-balances` | generated-template | admin | `/admin/finance/supplier-balances` |
| `/admin/grading-rules` | generated-template | admin | `/admin/grading-rules` |
| `/admin/identifiers` | generated-template | admin | `/admin/identifiers` |
| `/admin/inspection-templates/[id]/edit` | generated-template | admin | `/admin/inspection-templates/${id}` |
| `/admin/inspection-templates/[id]` | generated-template | admin | `/admin/inspection-templates/${id}` |
| `/admin/inspection-templates/new` | generated-template | admin | `/admin/inspection-templates` |
| `/admin/inspection-templates` | generated-template | admin | `/admin/inspection-templates` |
| `/admin/inspections/[id]` | generated-template | admin | `/admin/inspections/${id}` |
| `/admin/inspections/[id]/results` | generated-template | admin | `/admin/inspections/${id}/results; /admin/inspections/${id}/results/results` |
| `/admin/inspections/[id]/review` | generated-template | admin | `/admin/inspections/${id}/review; /admin/inspections/${id}/review/approve` |
| `/admin/inspections/new` | generated-template | admin | `/admin/inspections` |
| `/admin/inspections` | generated-template | admin | `/admin/inspections` |
| `/admin/integrations/[provider]` | generated-template | admin | `/admin/integrations/${provider}` |
| `/admin/integrations/events/[id]` | generated-template | admin | `/admin/integrations/events/${id}; /admin/integrations/events/${id}/test` |
| `/admin/integrations/events` | generated-template | admin | `/admin/integrations/events` |
| `/admin/integrations/health` | generated-template | admin | `/admin/integrations/health` |
| `/admin/integrations/jobs/[id]` | generated-template | admin | `/admin/integrations/jobs/${id}; /admin/integrations/jobs/${id}/test` |
| `/admin/integrations/jobs` | generated-template | admin | `/admin/integrations/jobs` |
| `/admin/integrations` | generated-template | admin | `/admin/integrations` |
| `/admin/inventory/adjustments/[id]` | generated-template | admin | `/admin/inventory/adjustments/${id}` |
| `/admin/inventory/adjustments/new` | generated-template | admin | `/admin/inventory/adjustments` |
| `/admin/inventory/adjustments` | generated-template | admin | `/admin/inventory/adjustments` |
| `/admin/inventory/balances` | generated-template | admin | `/admin/inventory/balances` |
| `/admin/inventory/batches/[id]` | generated-template | admin | `/admin/inventory/batches/${id}` |
| `/admin/inventory/batches` | generated-template | admin | `/admin/inventory/batches` |
| `/admin/inventory/counts/[id]` | generated-template | admin | `/admin/inventory/counts/${id}` |
| `/admin/inventory/counts/new` | generated-template | admin | `/admin/inventory/counts` |
| `/admin/inventory/counts` | generated-template | admin | `/admin/inventory/counts` |
| `/admin/inventory/damaged` | generated-template | admin | `/admin/inventory/damaged` |
| `/admin/inventory/movements` | generated-template | admin | `/admin/inventory/movements` |
| `/admin/inventory` | generated-template | admin | `/admin/inventory` |
| `/admin/inventory/quarantine` | generated-template | admin | `/admin/inventory/quarantine` |
| `/admin/inventory/reservations/[id]` | generated-template | admin | `/admin/inventory/reservations/${id}` |
| `/admin/inventory/reservations` | generated-template | admin | `/admin/inventory/reservations` |
| `/admin/inventory/transfers/[id]` | generated-template | admin | `/admin/inventory/transfers/${id}` |
| `/admin/inventory/transfers/[id]/receive` | generated-template | admin | `/admin/inventory/transfers/${id}/receive` |
| `/admin/inventory/transfers/new` | generated-template | admin | `/admin/inventory/transfers` |
| `/admin/inventory/transfers` | generated-template | admin | `/admin/inventory/transfers` |
| `/admin/inventory/units/[id]/costs` | generated-template | admin | `/admin/inventory/units/${id}/costs` |
| `/admin/inventory/units/[id]/edit` | generated-template | admin | `/admin/inventory/units/${id}` |
| `/admin/inventory/units/[id]/history` | generated-template | admin | `/admin/inventory/units/${id}/history` |
| `/admin/inventory/units/[id]/identifiers` | generated-template | admin | `/admin/inventory/units/${id}/identifiers` |
| `/admin/inventory/units/[id]` | generated-template | admin | `/admin/inventory/units/${id}` |
| `/admin/inventory/units/new` | generated-template | admin | `/admin/inventory/units` |
| `/admin/inventory/units` | generated-template | admin | `/admin/inventory/units` |
| `/admin/listings/[id]/edit` | generated-template | admin | `/admin/listings/${id}` |
| `/admin/listings/[id]` | generated-template | admin | `/admin/listings/${id}; /admin/listings/${id}/publish; /admin/listings/${id}/unpublish` |
| `/admin/listings/new` | generated-template | admin | `/admin/listings` |
| `/admin/listings` | generated-template | admin | `/admin/listings` |
| `/admin/listings/scheduled` | generated-template | admin | `/admin/listings/scheduled` |
| `/admin/marketing/notifications/[id]` | generated-template | admin | `/admin/marketing/notifications/${id}` |
| `/admin/marketing/notifications` | generated-template | admin | `/admin/marketing/notifications` |
| `/admin/marketing` | generated-template | admin | `/admin/marketing` |
| `/admin/marketing/redirects` | generated-template | admin | `/admin/marketing/redirects` |
| `/admin/marketing/seo` | generated-template | admin | `/admin/marketing/seo` |
| `/admin/orders/[id]/fulfillment` | generated-template | admin | `/admin/orders/${id}/fulfillment; /admin/orders/${id}/fulfillment/cancel; /admin/orders/${id}/fulfillment/confirm` |
| `/admin/orders/[id]/history` | generated-template | admin | `/admin/orders/${id}/history; /admin/orders/${id}/history/cancel; /admin/orders/${id}/history/confirm` |
| `/admin/orders/[id]` | generated-template | admin | `/admin/orders/${id}; /admin/orders/${id}/cancel; /admin/orders/${id}/confirm` |
| `/admin/orders/[id]/payment` | generated-template | admin | `/admin/orders/${id}/payment; /admin/orders/${id}/payment/cancel; /admin/orders/${id}/payment/confirm` |
| `/admin/orders/cancellations/[id]` | generated-template | admin | `/admin/orders/cancellations/${id}; /admin/orders/cancellations/${id}/cancel; /admin/orders/cancellations/${id}/confirm` |
| `/admin/orders/cancellations` | generated-template | admin | `/admin/orders/cancellations` |
| `/admin/orders` | generated-template | admin | `/admin/orders` |
| `/admin/orders/queue` | generated-template | admin | `/admin/orders/queue` |
| `/admin/packing/[id]` | generated-template | admin | `/admin/packing/${id}` |
| `/admin/packing` | generated-template | admin | `/admin/packing` |
| `/admin` | hand-written | admin | `—` |
| `/admin/parts/[id]/edit` | generated-template | admin | `/admin/parts/${id}` |
| `/admin/parts/[id]` | generated-template | admin | `/admin/parts/${id}` |
| `/admin/parts/movements` | generated-template | admin | `/admin/parts/movements` |
| `/admin/parts/new` | generated-template | admin | `/admin/parts` |
| `/admin/parts` | generated-template | admin | `/admin/parts` |
| `/admin/parts/stock` | generated-template | admin | `/admin/parts/stock` |
| `/admin/permissions` | generated-template | admin | `/admin/permissions` |
| `/admin/picking/[id]` | generated-template | admin | `/admin/picking/${id}` |
| `/admin/picking` | generated-template | admin | `/admin/picking` |
| `/admin/pickups/[id]` | generated-template | admin | `/admin/pickups/${id}` |
| `/admin/pickups` | generated-template | admin | `/admin/pickups` |
| `/admin/pricing/bulk` | generated-template | admin | `/admin/pricing/bulk` |
| `/admin/pricing/history` | generated-template | admin | `/admin/pricing/history` |
| `/admin/pricing` | generated-template | admin | `/admin/pricing` |
| `/admin/products/[id]/attributes` | generated-template | admin | `/admin/products/${id}/attributes; /admin/products/${id}/attributes/archive` |
| `/admin/products/[id]/edit` | generated-template | admin | `/admin/products/${id}` |
| `/admin/products/[id]/history` | generated-template | admin | `/admin/products/${id}/history; /admin/products/${id}/history/archive` |
| `/admin/products/[id]/media` | generated-template | admin | `/admin/products/${id}/media; /admin/products/${id}/media/archive` |
| `/admin/products/[id]` | generated-template | admin | `/admin/products/${id}; /admin/products/${id}/archive` |
| `/admin/products/[id]/variants` | generated-template | admin | `/admin/products/${id}/variants; /admin/products/${id}/variants/archive` |
| `/admin/products/export` | generated-template | admin | `/admin/products/export` |
| `/admin/products/import/[id]` | generated-template | admin | `/admin/products/import/${id}; /admin/products/import/${id}/archive` |
| `/admin/products/import` | generated-template | admin | `/admin/products/import` |
| `/admin/products/new` | generated-template | admin | `/admin/products` |
| `/admin/products` | generated-template | admin | `/admin/products` |
| `/admin/promotions/[id]/edit` | generated-template | admin | `/admin/promotions/${id}` |
| `/admin/promotions/[id]` | generated-template | admin | `/admin/promotions/${id}` |
| `/admin/promotions/new` | generated-template | admin | `/admin/promotions` |
| `/admin/promotions` | generated-template | admin | `/admin/promotions` |
| `/admin/purchases/[id]/approve` | generated-template | admin | `/admin/purchases/${id}/approve; /admin/purchases/${id}/approve/approve` |
| `/admin/purchases/[id]/edit` | generated-template | admin | `/admin/purchases/${id}` |
| `/admin/purchases/[id]` | generated-template | admin | `/admin/purchases/${id}` |
| `/admin/purchases/[id]/receive` | generated-template | admin | `/admin/purchases/${id}/receive; /admin/purchases/${id}/receive/receive` |
| `/admin/purchases/new` | generated-template | admin | `/admin/purchases` |
| `/admin/purchases` | generated-template | admin | `/admin/purchases` |
| `/admin/quality-control` | generated-template | admin | `/admin/quality-control` |
| `/admin/quality-control/reinspection` | generated-template | admin | `/admin/quality-control/reinspection` |
| `/admin/receipts/[id]` | generated-template | admin | `/admin/receipts/${id}` |
| `/admin/receipts` | generated-template | admin | `/admin/receipts` |
| `/admin/refunds/[id]` | generated-template | admin | `/admin/refunds/${id}; /admin/refunds/${id}/approve` |
| `/admin/refunds` | generated-template | admin | `/admin/refunds` |
| `/admin/repairs/[id]/costs` | generated-template | admin | `/admin/repairs/${id}/costs` |
| `/admin/repairs/[id]/diagnosis` | generated-template | admin | `/admin/repairs/${id}/diagnosis` |
| `/admin/repairs/[id]` | generated-template | admin | `/admin/repairs/${id}` |
| `/admin/repairs/[id]/parts` | generated-template | admin | `/admin/repairs/${id}/parts` |
| `/admin/repairs/[id]/review` | generated-template | admin | `/admin/repairs/${id}/review` |
| `/admin/repairs/new` | generated-template | admin | `/admin/repairs` |
| `/admin/repairs` | generated-template | admin | `/admin/repairs` |
| `/admin/replacements/[id]` | generated-template | admin | `/admin/replacements/${id}; /admin/replacements/${id}/allocate` |
| `/admin/replacements` | generated-template | admin | `/admin/replacements` |
| `/admin/reports/customers` | generated-template | admin | `/admin/reports/customers` |
| `/admin/reports/exports/[id]` | generated-template | admin | `/admin/reports/exports/${id}` |
| `/admin/reports/exports` | generated-template | admin | `/admin/reports/exports` |
| `/admin/reports/inventory` | generated-template | admin | `/admin/reports/inventory` |
| `/admin/reports` | generated-template | admin | `/admin/reports` |
| `/admin/reports/profit` | generated-template | admin | `/admin/reports/profit` |
| `/admin/reports/purchasing` | generated-template | admin | `/admin/reports/purchasing` |
| `/admin/reports/returns` | generated-template | admin | `/admin/reports/returns` |
| `/admin/reports/sales` | generated-template | admin | `/admin/reports/sales` |
| `/admin/reports/warranty` | generated-template | admin | `/admin/reports/warranty` |
| `/admin/returns/[id]/inspection` | generated-template | admin | `/admin/returns/${id}/inspection` |
| `/admin/returns/[id]/intake` | generated-template | admin | `/admin/returns/${id}/intake` |
| `/admin/returns/[id]` | generated-template | admin | `/admin/returns/${id}` |
| `/admin/returns/[id]/resolution` | generated-template | admin | `/admin/returns/${id}/resolution; /admin/returns/${id}/resolution/resolve` |
| `/admin/returns/[id]/review` | generated-template | admin | `/admin/returns/${id}/review; /admin/returns/${id}/review/approve` |
| `/admin/returns` | generated-template | admin | `/admin/returns` |
| `/admin/roles/[id]` | generated-template | admin | `/admin/roles/${id}; /admin/roles/${id}/revoke-sessions` |
| `/admin/roles/new` | generated-template | admin | `/admin/roles` |
| `/admin/roles` | generated-template | admin | `/admin/roles` |
| `/admin/search` | generated-template | admin | `/admin/search` |
| `/admin/service-jobs/[id]` | generated-template | admin | `/admin/service-jobs/${id}` |
| `/admin/service-jobs` | generated-template | admin | `/admin/service-jobs` |
| `/admin/settings/business` | generated-template | admin | `/admin/settings/business` |
| `/admin/settings/checkout` | generated-template | admin | `/admin/settings/checkout` |
| `/admin/settings/notifications` | generated-template | admin | `/admin/settings/notifications` |
| `/admin/settings` | generated-template | admin | `/admin/settings` |
| `/admin/settings/security` | generated-template | admin | `/admin/settings/security` |
| `/admin/settings/shipping-rates/[id]` | generated-template | admin | `/admin/settings/shipping-rates/${id}` |
| `/admin/settings/shipping-rates` | generated-template | admin | `/admin/settings/shipping-rates` |
| `/admin/settings/shipping-zones/[id]` | generated-template | admin | `/admin/settings/shipping-zones/${id}` |
| `/admin/settings/shipping-zones` | generated-template | admin | `/admin/settings/shipping-zones` |
| `/admin/settings/tax` | generated-template | admin | `/admin/settings/tax` |
| `/admin/settings/warranty` | generated-template | admin | `/admin/settings/warranty` |
| `/admin/shipments/[id]/dispatch` | generated-template | admin | `/admin/shipments/${id}/dispatch; /admin/shipments/${id}/dispatch/dispatch` |
| `/admin/shipments/[id]` | generated-template | admin | `/admin/shipments/${id}` |
| `/admin/shipments/[id]/tracking` | generated-template | admin | `/admin/shipments/${id}/tracking` |
| `/admin/shipments/new` | generated-template | admin | `/admin/shipments` |
| `/admin/shipments` | generated-template | admin | `/admin/shipments` |
| `/admin/staff/[id]/edit` | generated-template | admin | `/admin/staff/${id}` |
| `/admin/staff/[id]` | generated-template | admin | `/admin/staff/${id}; /admin/staff/${id}/revoke-sessions` |
| `/admin/staff/new` | generated-template | admin | `/admin/staff` |
| `/admin/staff` | generated-template | admin | `/admin/staff` |
| `/admin/supplier-payments/[id]` | generated-template | admin | `/admin/supplier-payments/${id}; /admin/supplier-payments/${id}/post` |
| `/admin/supplier-payments/new` | generated-template | admin | `/admin/supplier-payments` |
| `/admin/supplier-payments` | generated-template | admin | `/admin/supplier-payments` |
| `/admin/supplier-returns/[id]` | generated-template | admin | `/admin/supplier-returns/${id}; /admin/supplier-returns/${id}/credit` |
| `/admin/supplier-returns/new` | generated-template | admin | `/admin/supplier-returns` |
| `/admin/supplier-returns` | generated-template | admin | `/admin/supplier-returns` |
| `/admin/suppliers/[id]/balance` | generated-template | admin | `/admin/suppliers/${id}/balance` |
| `/admin/suppliers/[id]/edit` | generated-template | admin | `/admin/suppliers/${id}` |
| `/admin/suppliers/[id]` | generated-template | admin | `/admin/suppliers/${id}` |
| `/admin/suppliers/[id]/payments` | generated-template | admin | `/admin/suppliers/${id}/payments` |
| `/admin/suppliers/[id]/purchases` | generated-template | admin | `/admin/suppliers/${id}/purchases` |
| `/admin/suppliers/new` | generated-template | admin | `/admin/suppliers` |
| `/admin/suppliers` | generated-template | admin | `/admin/suppliers` |
| `/admin/tasks` | generated-template | admin | `/admin/tasks` |
| `/admin/tickets/[id]` | generated-template | admin | `/admin/tickets/${id}; /admin/tickets/${id}/close` |
| `/admin/tickets/assigned` | generated-template | admin | `/admin/tickets/assigned` |
| `/admin/tickets` | generated-template | admin | `/admin/tickets` |
| `/admin/tickets/unassigned` | generated-template | admin | `/admin/tickets/unassigned` |
| `/admin/variants/[id]/edit` | generated-template | admin | `/admin/variants/${id}` |
| `/admin/variants/[id]` | generated-template | admin | `/admin/variants/${id}` |
| `/admin/variants/new` | generated-template | admin | `/admin/variants` |
| `/admin/variants` | generated-template | admin | `/admin/variants` |
| `/admin/warehouses/[id]/bins` | generated-template | admin | `/admin/warehouses/${id}/bins` |
| `/admin/warehouses/[id]/edit` | generated-template | admin | `/admin/warehouses/${id}` |
| `/admin/warehouses/[id]` | generated-template | admin | `/admin/warehouses/${id}` |
| `/admin/warehouses/[id]/stock` | generated-template | admin | `/admin/warehouses/${id}/stock` |
| `/admin/warehouses/new` | generated-template | admin | `/admin/warehouses` |
| `/admin/warehouses` | generated-template | admin | `/admin/warehouses` |
| `/admin/warranty/claims/[id]` | generated-template | admin | `/admin/warranty/claims/${id}` |
| `/admin/warranty/claims/[id]/resolution` | generated-template | admin | `/admin/warranty/claims/${id}/resolution; /admin/warranty/claims/${id}/resolution/resolve` |
| `/admin/warranty/claims/[id]/review` | generated-template | admin | `/admin/warranty/claims/${id}/review; /admin/warranty/claims/${id}/review/approve` |
| `/admin/warranty/claims` | generated-template | admin | `/admin/warranty/claims` |
| `/admin/warranty/policies/[id]` | generated-template | admin | `/admin/warranty/policies/${id}` |
| `/admin/warranty/policies/new` | generated-template | admin | `/admin/warranty/policies` |
| `/admin/warranty/policies` | generated-template | admin | `/admin/warranty/policies` |
| `/auth/recovery` | hand-written | public | `—` |
| `/blog/[slug]` | generated-template | public | `/content/blogs/${slug}` |
| `/blog/category/[slug]` | generated-template | public | `/content/blogs?category=${slug}` |
| `/blog` | generated-template | public | `/content/blogs` |
| `/brands/[slug]` | hand-written | public | `/catalog/products?brand=${encodeURIComponent(slug)}` |
| `/brands` | hand-written | public | `/catalog/brands` |
| `/bundles/[slug]` | generated-template | public | `/catalog/bundles/${slug}` |
| `/bundles` | generated-template | public | `/catalog/bundles` |
| `/cart` | hand-written | public | `/cart` |
| `/categories/[...slug]` | hand-written | public | `/catalog/products?category=${encodeURIComponent(path)}` |
| `/categories` | hand-written | public | `/catalog/categories` |
| `/checkout/address` | hand-written | public | `—` |
| `/checkout/cancelled` | hand-written | public | `—` |
| `/checkout/delivery` | hand-written | public | `—` |
| `/checkout/failed` | hand-written | public | `—` |
| `/checkout` | hand-written | public | `—` |
| `/checkout/payment` | hand-written | public | `—` |
| `/checkout/pending` | hand-written | public | `—` |
| `/checkout/retry` | hand-written | public | `—` |
| `/checkout/review` | hand-written | public | `—` |
| `/checkout/success` | hand-written | public | `—` |
| `/collections/[slug]` | generated-template | public | `/catalog/collections/${slug}` |
| `/collections` | generated-template | public | `/catalog/collections` |
| `/compare` | hand-written | public | `/catalog/products` |
| `/compatibility` | generated-template | public | `/catalog/compatibility` |
| `/condition-guide` | generated-template | public | `—` |
| `/contact` | generated-template | public | `—` |
| `/deals/[slug]` | generated-template | public | `/catalog/deals/${slug}` |
| `/deals` | generated-template | public | `/catalog/deals` |
| `/faq` | generated-template | public | `/content/faqs` |
| `/forgot-password` | hand-written | public | `—` |
| `/guides/[slug]` | generated-template | public | `/content/blogs/${slug}` |
| `/guides` | generated-template | public | `/content/blogs?category=guides` |
| `/help/[slug]` | generated-template | public | `/content/faqs/${slug}` |
| `/help` | generated-template | public | `/content/faqs` |
| `/inspection-guide` | generated-template | public | `—` |
| `/login` | hand-written | public | `—` |
| `/mfa` | hand-written | public | `—` |
| `/new-arrivals` | generated-template | public | `/catalog/products?condition=new` |
| `/open-box` | generated-template | public | `/catalog/products?condition=open-box` |
| `/` | hand-written | public | `/catalog/deals?limit=8; /catalog/products?condition=new&limit=8; /catalog/products?condition=refurbished&limit=8; /catalog/products?condition=used-a&limit=8; /catalog/products?featured=true&limit=8` |
| `/pre-owned` | generated-template | public | `/catalog/products?condition=used-a` |
| `/privacy-policy` | generated-template | public | `—` |
| `/products/[slug]` | hand-written | public | `—` |
| `/products` | hand-written | public | `/catalog/products` |
| `/refurbished` | generated-template | public | `/catalog/products?condition=refurbished` |
| `/register` | hand-written | public | `—` |
| `/reset-password` | hand-written | public | `—` |
| `/return-policy` | generated-template | public | `—` |
| `/search` | hand-written | public | `/catalog/search?q=${encodeURIComponent(q)}` |
| `/shipping-policy` | generated-template | public | `—` |
| `/terms` | generated-template | public | `—` |
| `/track-order` | generated-template | public | `/orders/guest/track` |
| `/verify-email` | hand-written | public | `—` |
| `/warranty-lookup` | generated-template | public | `/warranty/lookup` |
| `/warranty-policy` | generated-template | public | `—` |

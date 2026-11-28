# SecondBoot Frontend — Route Inventory

Source of truth: `frontend/route-inventory.json` (machine-readable, generated
from the actual `src/app/**/page.tsx` files).
Counted with: `find src/app -name page.tsx | wc -l` → **356**.

| Group | Count | Spec §15 |
|---|---|---|
| Public + customer (incl. checkout/auth) | 58 | part of 86 |
| Account (`/account/*`) | 28 | part of 86 |
| Admin (`/admin/*`) | 270 | 270 |
| **Total** | **356** | **356** |

28 routes are hand-written rich pages (home, catalog, product detail,
search, compare, cart, checkout steps, auth, admin dashboard). The other 328
are generated from shared templates (`src/components/templates.tsx`,
`src/components/catalog-page.tsx`, `src/components/account-sections.tsx`):
PublicList / PublicDetail / ContentPage / AccountPage / AdminListPage /
AdminDetailPage / AdminFormPage. Generator: `frontend/scripts/generate-routes.py`
(parses §15 of the master prompt).

Every route implements the shared page contract: loading skeleton, empty
state, recoverable error + retry, forbidden/not-found state, mobile layout,
keyboard usability. Lists have server pagination, stable sort, URL-synced
filters and reset. Edits have version/If-Match handling and unsaved-change
warnings. Destructive/money actions require confirmation + reason.

## API verification (live, 2026-11-28 — frontend verified against the running backend)

The backend was live on `http://localhost:4000` during verification, then
went down again while its agent re-ran integration tests + seed. All
`VERIFIED` rows below were confirmed with real HTTP responses; `404` rows
were confirmed as genuinely absent (the pages render the real error state).

VERIFIED live:
- `GET /catalog/products` (+ `?category=<slug>`, `?brand=<slug>`,
  `?condition=<code>`, `?sort=price-asc`, `?q=` via `/catalog/search`) —
  listing shape: `{id, slug, title, priceMinor: string, compareAtMinor,
  currency, condition: {code,label,grade}, variant: {sku,name,trackingMode},
  model: {slug,name}, brand: {slug,name}, category: {slug,title},
  primaryMediaKey, publishAt}`. Detail adds `description, media: [],
  specs: [], warrantyPolicyVersion: {durationDays}, stock: {kind,
  unitStatus, available}`. Normalised by `normalizeProduct`
  (`src/lib/types.ts`). No public image URL exists yet — `primaryMediaKey`
  is a storage key; listing media is served only via HMAC-signed
  `/api/v1/files/:id/content?token=…`, so cards show the honest no-photo
  state until the backend returns a public media URL.
- `GET /catalog/categories`, `/catalog/brands` (list only),
  `/content/pages/:slug` (returns `bodyHtml`), `/content/blogs`,
  `/content/faqs` (both return `{data, meta?}`; blogs meta is
  `{total, limit, page, pages}`).
- `GET /cart` (guest cart works), `POST /cart/items` — **requires CSRF**:
  double-submit, `sb_csrf` cookie echoed as `X-CSRF-Token` (implemented in
  `src/services/api.ts`; verified live: add-to-cart returned `itemCount: 1`,
  `subtotalMinor: "3200000"`). Cart item shape:
  `{id, listingId, quantity, unitPriceMinor, lineTotalMinor,
  listing: {title, priceMinor, condition: {label}}}`.
- `GET /orders/guest/track` requires `number` + `token` query params
  (not order+contact).
- `GET /auth/me`, `GET /admin/orders` return 401 unauthenticated (gates work).

CONFIRMED ABSENT (404) — pages show the real error/empty state, no fake data:
- `GET /catalog/search/suggestions` — header suggestions now use
  `GET /catalog/search?q=…` instead.
- `GET /catalog/collections`, `GET /catalog/deals` — `/collections`,
  `/deals` (+ detail) pages render the API error state until the backend
  adds them.
- `GET /catalog/brands/:slug` — `/brands/[slug]` uses
  `GET /catalog/products?brand=<slug>` (verified) instead.

NOT YET VERIFIED (backend was down / unseeded at check time): all
`POST /checkout/*`, `/account/*` mutations, admin mutations, file upload,
payment/webhook flows. They are wired to the §9 contract and surface real
API errors; live verification needs the backend up with an authenticated
session (owner seed: see root README).

### Public and customer routes (58)

| Route | Template | API dependency |
|---|---|---|
| `/about` | generated-template | `—` |
| `/accessibility` | generated-template | `—` |
| `/auth/recovery` | hand-written | `—` |
| `/blog/[slug]` | generated-template | `/content/blogs/${slug}` |
| `/blog/category/[slug]` | generated-template | `/content/blogs?category=${slug}` |
| `/blog` | generated-template | `/content/blogs` |
| `/brands/[slug]` | hand-written | `/catalog/products?brand=${encodeURIComponent(slug)}` |
| `/brands` | hand-written | `/catalog/brands` |
| `/bundles/[slug]` | generated-template | `/catalog/bundles/${slug}` |
| `/bundles` | generated-template | `/catalog/bundles` |
| `/cart` | hand-written | `/cart` |
| `/categories/[...slug]` | hand-written | `/catalog/products?category=${encodeURIComponent(path)}` |
| `/categories` | hand-written | `/catalog/categories` |
| `/checkout/address` | hand-written | `—` |
| `/checkout/cancelled` | hand-written | `—` |
| `/checkout/delivery` | hand-written | `—` |
| `/checkout/failed` | hand-written | `—` |
| `/checkout` | hand-written | `—` |
| `/checkout/payment` | hand-written | `—` |
| `/checkout/pending` | hand-written | `—` |
| `/checkout/retry` | hand-written | `—` |
| `/checkout/review` | hand-written | `—` |
| `/checkout/success` | hand-written | `—` |
| `/collections/[slug]` | generated-template | `/catalog/collections/${slug}` |
| `/collections` | generated-template | `/catalog/collections` |
| `/compare` | hand-written | `/catalog/products` |
| `/compatibility` | generated-template | `/catalog/compatibility` |
| `/condition-guide` | generated-template | `—` |
| `/contact` | generated-template | `—` |
| `/deals/[slug]` | generated-template | `/catalog/deals/${slug}` |
| `/deals` | generated-template | `/catalog/deals` |
| `/faq` | generated-template | `/content/faqs` |
| `/forgot-password` | hand-written | `—` |
| `/guides/[slug]` | generated-template | `/content/blogs/${slug}` |
| `/guides` | generated-template | `/content/blogs?category=guides` |
| `/help/[slug]` | generated-template | `/content/faqs/${slug}` |
| `/help` | generated-template | `/content/faqs` |
| `/inspection-guide` | generated-template | `—` |
| `/login` | hand-written | `—` |
| `/mfa` | hand-written | `—` |
| `/new-arrivals` | generated-template | `/catalog/products?condition=new` |
| `/open-box` | generated-template | `/catalog/products?condition=open-box` |
| `/` | hand-written | `/catalog/deals?limit=8; /catalog/products?condition=new&limit=8; /catalog/products?condition=refurbished&limit=8; /catalog/products?condition=used-a&limit=8; /catalog/products?featured=true&limit=8` |
| `/pre-owned` | generated-template | `/catalog/products?condition=used-a` |
| `/privacy-policy` | generated-template | `—` |
| `/products/[slug]` | hand-written | `—` |
| `/products` | hand-written | `/catalog/products` |
| `/refurbished` | generated-template | `/catalog/products?condition=refurbished` |
| `/register` | hand-written | `—` |
| `/reset-password` | hand-written | `—` |
| `/return-policy` | generated-template | `—` |
| `/search` | hand-written | `/catalog/search?q=${encodeURIComponent(q)}` |
| `/shipping-policy` | generated-template | `—` |
| `/terms` | generated-template | `—` |
| `/track-order` | generated-template | `/orders/guest/track` |
| `/verify-email` | hand-written | `—` |
| `/warranty-lookup` | generated-template | `/warranty/lookup` |
| `/warranty-policy` | generated-template | `—` |

### Account routes (28)

| Route | Template | API dependency |
|---|---|---|
| `/account/addresses/[id]/edit` | generated-template | `—` |
| `/account/addresses/new` | generated-template | `—` |
| `/account/addresses` | generated-template | `/account/addresses` |
| `/account/notifications` | generated-template | `—` |
| `/account/orders/[id]/cancel` | generated-template | `/account/orders/cancel` |
| `/account/orders/[id]/invoice` | generated-template | `/account/orders/${id}/invoice` |
| `/account/orders/[id]` | generated-template | `/account/orders/${id}` |
| `/account/orders/[id]/tracking` | generated-template | `/account/orders/${id}/tracking` |
| `/account/orders` | generated-template | `/account/orders` |
| `/account` | generated-template | `—` |
| `/account/preferences` | generated-template | `—` |
| `/account/privacy` | generated-template | `—` |
| `/account/profile` | generated-template | `—` |
| `/account/recently-viewed` | generated-template | `—` |
| `/account/refunds/[id]` | generated-template | `/account/refunds/${id}` |
| `/account/refunds` | generated-template | `/account/refunds` |
| `/account/returns/[id]` | generated-template | `/account/returns/${id}` |
| `/account/returns/new` | generated-template | `/account/returns` |
| `/account/returns` | generated-template | `/account/returns` |
| `/account/security` | generated-template | `—` |
| `/account/sessions` | generated-template | `—` |
| `/account/tickets/[id]` | generated-template | `/account/tickets/${id}` |
| `/account/tickets/new` | generated-template | `/account/tickets` |
| `/account/tickets` | generated-template | `/account/tickets` |
| `/account/warranty/[id]` | generated-template | `/account/warranty-claims/${id}` |
| `/account/warranty/new` | generated-template | `/account/warranty-claims` |
| `/account/warranty` | generated-template | `/account/warranty-claims` |
| `/account/wishlist` | generated-template | `—` |

### Admin routes (270)

| Route | Template | API dependency |
|---|---|---|
| `/admin/activity` | generated-template | `/admin/activity` |
| `/admin/alerts` | generated-template | `/admin/alerts` |
| `/admin/attribute-groups/[id]` | generated-template | `/admin/attribute-groups/${id}` |
| `/admin/attribute-groups` | generated-template | `/admin/attribute-groups` |
| `/admin/attributes/[id]/edit` | generated-template | `/admin/attributes/${id}` |
| `/admin/attributes/[id]` | generated-template | `/admin/attributes/${id}` |
| `/admin/attributes/new` | generated-template | `/admin/attributes` |
| `/admin/attributes` | generated-template | `/admin/attributes` |
| `/admin/audit/[id]` | generated-template | `/admin/audit/${id}` |
| `/admin/audit` | generated-template | `/admin/audit` |
| `/admin/barcodes` | generated-template | `/admin/barcodes` |
| `/admin/brands/[id]/edit` | generated-template | `/admin/brands/${id}` |
| `/admin/brands/[id]` | generated-template | `/admin/brands/${id}` |
| `/admin/brands/new` | generated-template | `/admin/brands` |
| `/admin/brands` | generated-template | `/admin/brands` |
| `/admin/bundles/[id]` | generated-template | `/admin/bundles/${id}` |
| `/admin/bundles/new` | generated-template | `/admin/bundles` |
| `/admin/bundles` | generated-template | `/admin/bundles` |
| `/admin/categories/[id]/attributes` | generated-template | `/admin/categories/${id}/attributes` |
| `/admin/categories/[id]/edit` | generated-template | `/admin/categories/${id}` |
| `/admin/categories/[id]` | generated-template | `/admin/categories/${id}` |
| `/admin/categories/new` | generated-template | `/admin/categories` |
| `/admin/categories` | generated-template | `/admin/categories` |
| `/admin/categories/tree` | generated-template | `/admin/categories/tree` |
| `/admin/cms/banners/[id]` | generated-template | `/admin/cms/banners/${id}` |
| `/admin/cms/banners/new` | generated-template | `/admin/cms/banners` |
| `/admin/cms/banners` | generated-template | `/admin/cms/banners` |
| `/admin/cms/blog/[id]` | generated-template | `/admin/cms/blog/${id}` |
| `/admin/cms/blog/categories` | generated-template | `/admin/cms/blog/categories` |
| `/admin/cms/blog/new` | generated-template | `/admin/cms/blog` |
| `/admin/cms/blog` | generated-template | `/admin/cms/blog` |
| `/admin/cms/faqs` | generated-template | `/admin/cms/faqs` |
| `/admin/cms/footer` | generated-template | `/admin/cms/footer` |
| `/admin/cms/homepage` | generated-template | `/admin/cms/homepage` |
| `/admin/cms/navigation` | generated-template | `/admin/cms/navigation` |
| `/admin/cms` | generated-template | `/admin/cms` |
| `/admin/cmss/[id]` | generated-template | `/admin/cms/pages/${id}` |
| `/admin/cmss/[id]/preview` | generated-template | `/admin/cms/pages/${id}/preview` |
| `/admin/cmss/new` | generated-template | `/admin/cms/pages` |
| `/admin/cmss` | generated-template | `/admin/cms/pages` |
| `/admin/cms/policies/[id]` | generated-template | `/admin/cms/policies/${id}` |
| `/admin/cms/policies` | generated-template | `/admin/cms/policies` |
| `/admin/cod/collections` | generated-template | `/admin/cod/collections` |
| `/admin/cod/settlements/[id]` | generated-template | `/admin/cod/settlements/${id}; /admin/cod/settlements/${id}/reconcile` |
| `/admin/cod/settlements` | generated-template | `/admin/cod/settlements` |
| `/admin/compatibility` | generated-template | `/admin/compatibility` |
| `/admin/conditions/[id]` | generated-template | `/admin/conditions/${id}` |
| `/admin/conditions` | generated-template | `/admin/conditions` |
| `/admin/coupons/[id]` | generated-template | `/admin/coupons/${id}` |
| `/admin/coupons/[id]/redemptions` | generated-template | `/admin/coupons/${id}/redemptions` |
| `/admin/coupons/new` | generated-template | `/admin/coupons` |
| `/admin/coupons` | generated-template | `/admin/coupons` |
| `/admin/customers/[id]/claims` | generated-template | `/admin/customers/${id}/claims; /admin/customers/${id}/claims/suspend` |
| `/admin/customers/[id]/notes` | generated-template | `/admin/customers/${id}/notes; /admin/customers/${id}/notes/suspend` |
| `/admin/customers/[id]/orders` | generated-template | `/admin/customers/${id}/orders; /admin/customers/${id}/orders/suspend` |
| `/admin/customers/[id]` | generated-template | `/admin/customers/${id}; /admin/customers/${id}/suspend` |
| `/admin/customers` | generated-template | `/admin/customers` |
| `/admin/delivery-exceptions/[id]` | generated-template | `/admin/delivery-exceptions/${id}` |
| `/admin/delivery-exceptions` | generated-template | `/admin/delivery-exceptions` |
| `/admin/finance/accounts` | generated-template | `/admin/finance/accounts` |
| `/admin/finance/cod` | generated-template | `/admin/finance/cod` |
| `/admin/finance/credit-notes/[id]` | generated-template | `/admin/finance/credit-notes/${id}` |
| `/admin/finance/credit-notes` | generated-template | `/admin/finance/credit-notes` |
| `/admin/finance/expenses/[id]` | generated-template | `/admin/finance/expenses/${id}` |
| `/admin/finance/expenses/new` | generated-template | `/admin/finance/expenses` |
| `/admin/finance/expenses` | generated-template | `/admin/finance/expenses` |
| `/admin/finance/invoices/[id]` | generated-template | `/admin/finance/invoices/${id}` |
| `/admin/finance/invoices` | generated-template | `/admin/finance/invoices` |
| `/admin/finance/journals/[id]` | generated-template | `/admin/finance/journals/${id}` |
| `/admin/finance/journals` | generated-template | `/admin/finance/journals` |
| `/admin/finance/margins` | generated-template | `/admin/finance/margins` |
| `/admin/finance` | generated-template | `/admin/finance` |
| `/admin/finance/payments/[id]` | generated-template | `/admin/finance/payments/${id}` |
| `/admin/finance/payments` | generated-template | `/admin/finance/payments` |
| `/admin/finance/periods` | generated-template | `/admin/finance/periods` |
| `/admin/finance/reconciliation/[id]` | generated-template | `/admin/finance/reconciliation/${id}` |
| `/admin/finance/reconciliation` | generated-template | `/admin/finance/reconciliation` |
| `/admin/finance/supplier-balances` | generated-template | `/admin/finance/supplier-balances` |
| `/admin/grading-rules` | generated-template | `/admin/grading-rules` |
| `/admin/identifiers` | generated-template | `/admin/identifiers` |
| `/admin/inspection-templates/[id]/edit` | generated-template | `/admin/inspection-templates/${id}` |
| `/admin/inspection-templates/[id]` | generated-template | `/admin/inspection-templates/${id}` |
| `/admin/inspection-templates/new` | generated-template | `/admin/inspection-templates` |
| `/admin/inspection-templates` | generated-template | `/admin/inspection-templates` |
| `/admin/inspections/[id]` | generated-template | `/admin/inspections/${id}` |
| `/admin/inspections/[id]/results` | generated-template | `/admin/inspections/${id}/results; /admin/inspections/${id}/results/results` |
| `/admin/inspections/[id]/review` | generated-template | `/admin/inspections/${id}/review; /admin/inspections/${id}/review/approve` |
| `/admin/inspections/new` | generated-template | `/admin/inspections` |
| `/admin/inspections` | generated-template | `/admin/inspections` |
| `/admin/integrations/[provider]` | generated-template | `/admin/integrations/${provider}` |
| `/admin/integrations/events/[id]` | generated-template | `/admin/integrations/events/${id}; /admin/integrations/events/${id}/test` |
| `/admin/integrations/events` | generated-template | `/admin/integrations/events` |
| `/admin/integrations/health` | generated-template | `/admin/integrations/health` |
| `/admin/integrations/jobs/[id]` | generated-template | `/admin/integrations/jobs/${id}; /admin/integrations/jobs/${id}/test` |
| `/admin/integrations/jobs` | generated-template | `/admin/integrations/jobs` |
| `/admin/integrations` | generated-template | `/admin/integrations` |
| `/admin/inventory/adjustments/[id]` | generated-template | `/admin/inventory/adjustments/${id}` |
| `/admin/inventory/adjustments/new` | generated-template | `/admin/inventory/adjustments` |
| `/admin/inventory/adjustments` | generated-template | `/admin/inventory/adjustments` |
| `/admin/inventory/balances` | generated-template | `/admin/inventory/balances` |
| `/admin/inventory/batches/[id]` | generated-template | `/admin/inventory/batches/${id}` |
| `/admin/inventory/batches` | generated-template | `/admin/inventory/batches` |
| `/admin/inventory/counts/[id]` | generated-template | `/admin/inventory/counts/${id}` |
| `/admin/inventory/counts/new` | generated-template | `/admin/inventory/counts` |
| `/admin/inventory/counts` | generated-template | `/admin/inventory/counts` |
| `/admin/inventory/damaged` | generated-template | `/admin/inventory/damaged` |
| `/admin/inventory/movements` | generated-template | `/admin/inventory/movements` |
| `/admin/inventory` | generated-template | `/admin/inventory` |
| `/admin/inventory/quarantine` | generated-template | `/admin/inventory/quarantine` |
| `/admin/inventory/reservations/[id]` | generated-template | `/admin/inventory/reservations/${id}` |
| `/admin/inventory/reservations` | generated-template | `/admin/inventory/reservations` |
| `/admin/inventory/transfers/[id]` | generated-template | `/admin/inventory/transfers/${id}` |
| `/admin/inventory/transfers/[id]/receive` | generated-template | `/admin/inventory/transfers/${id}/receive` |
| `/admin/inventory/transfers/new` | generated-template | `/admin/inventory/transfers` |
| `/admin/inventory/transfers` | generated-template | `/admin/inventory/transfers` |
| `/admin/inventory/units/[id]/costs` | generated-template | `/admin/inventory/units/${id}/costs` |
| `/admin/inventory/units/[id]/edit` | generated-template | `/admin/inventory/units/${id}` |
| `/admin/inventory/units/[id]/history` | generated-template | `/admin/inventory/units/${id}/history` |
| `/admin/inventory/units/[id]/identifiers` | generated-template | `/admin/inventory/units/${id}/identifiers` |
| `/admin/inventory/units/[id]` | generated-template | `/admin/inventory/units/${id}` |
| `/admin/inventory/units/new` | generated-template | `/admin/inventory/units` |
| `/admin/inventory/units` | generated-template | `/admin/inventory/units` |
| `/admin/listings/[id]/edit` | generated-template | `/admin/listings/${id}` |
| `/admin/listings/[id]` | generated-template | `/admin/listings/${id}; /admin/listings/${id}/publish; /admin/listings/${id}/unpublish` |
| `/admin/listings/new` | generated-template | `/admin/listings` |
| `/admin/listings` | generated-template | `/admin/listings` |
| `/admin/listings/scheduled` | generated-template | `/admin/listings/scheduled` |
| `/admin/marketing/notifications/[id]` | generated-template | `/admin/marketing/notifications/${id}` |
| `/admin/marketing/notifications` | generated-template | `/admin/marketing/notifications` |
| `/admin/marketing` | generated-template | `/admin/marketing` |
| `/admin/marketing/redirects` | generated-template | `/admin/marketing/redirects` |
| `/admin/marketing/seo` | generated-template | `/admin/marketing/seo` |
| `/admin/orders/[id]/fulfillment` | generated-template | `/admin/orders/${id}/fulfillment; /admin/orders/${id}/fulfillment/cancel; /admin/orders/${id}/fulfillment/confirm` |
| `/admin/orders/[id]/history` | generated-template | `/admin/orders/${id}/history; /admin/orders/${id}/history/cancel; /admin/orders/${id}/history/confirm` |
| `/admin/orders/[id]` | generated-template | `/admin/orders/${id}; /admin/orders/${id}/cancel; /admin/orders/${id}/confirm` |
| `/admin/orders/[id]/payment` | generated-template | `/admin/orders/${id}/payment; /admin/orders/${id}/payment/cancel; /admin/orders/${id}/payment/confirm` |
| `/admin/orders/cancellations/[id]` | generated-template | `/admin/orders/cancellations/${id}; /admin/orders/cancellations/${id}/cancel; /admin/orders/cancellations/${id}/confirm` |
| `/admin/orders/cancellations` | generated-template | `/admin/orders/cancellations` |
| `/admin/orders` | generated-template | `/admin/orders` |
| `/admin/orders/queue` | generated-template | `/admin/orders/queue` |
| `/admin/packing/[id]` | generated-template | `/admin/packing/${id}` |
| `/admin/packing` | generated-template | `/admin/packing` |
| `/admin` | hand-written | `—` |
| `/admin/parts/[id]/edit` | generated-template | `/admin/parts/${id}` |
| `/admin/parts/[id]` | generated-template | `/admin/parts/${id}` |
| `/admin/parts/movements` | generated-template | `/admin/parts/movements` |
| `/admin/parts/new` | generated-template | `/admin/parts` |
| `/admin/parts` | generated-template | `/admin/parts` |
| `/admin/parts/stock` | generated-template | `/admin/parts/stock` |
| `/admin/permissions` | generated-template | `/admin/permissions` |
| `/admin/picking/[id]` | generated-template | `/admin/picking/${id}` |
| `/admin/picking` | generated-template | `/admin/picking` |
| `/admin/pickups/[id]` | generated-template | `/admin/pickups/${id}` |
| `/admin/pickups` | generated-template | `/admin/pickups` |
| `/admin/pricing/bulk` | generated-template | `/admin/pricing/bulk` |
| `/admin/pricing/history` | generated-template | `/admin/pricing/history` |
| `/admin/pricing` | generated-template | `/admin/pricing` |
| `/admin/products/[id]/attributes` | generated-template | `/admin/products/${id}/attributes; /admin/products/${id}/attributes/archive` |
| `/admin/products/[id]/edit` | generated-template | `/admin/products/${id}` |
| `/admin/products/[id]/history` | generated-template | `/admin/products/${id}/history; /admin/products/${id}/history/archive` |
| `/admin/products/[id]/media` | generated-template | `/admin/products/${id}/media; /admin/products/${id}/media/archive` |
| `/admin/products/[id]` | generated-template | `/admin/products/${id}; /admin/products/${id}/archive` |
| `/admin/products/[id]/variants` | generated-template | `/admin/products/${id}/variants; /admin/products/${id}/variants/archive` |
| `/admin/products/export` | generated-template | `/admin/products/export` |
| `/admin/products/import/[id]` | generated-template | `/admin/products/import/${id}; /admin/products/import/${id}/archive` |
| `/admin/products/import` | generated-template | `/admin/products/import` |
| `/admin/products/new` | generated-template | `/admin/products` |
| `/admin/products` | generated-template | `/admin/products` |
| `/admin/promotions/[id]/edit` | generated-template | `/admin/promotions/${id}` |
| `/admin/promotions/[id]` | generated-template | `/admin/promotions/${id}` |
| `/admin/promotions/new` | generated-template | `/admin/promotions` |
| `/admin/promotions` | generated-template | `/admin/promotions` |
| `/admin/purchases/[id]/approve` | generated-template | `/admin/purchases/${id}/approve; /admin/purchases/${id}/approve/approve` |
| `/admin/purchases/[id]/edit` | generated-template | `/admin/purchases/${id}` |
| `/admin/purchases/[id]` | generated-template | `/admin/purchases/${id}` |
| `/admin/purchases/[id]/receive` | generated-template | `/admin/purchases/${id}/receive; /admin/purchases/${id}/receive/receive` |
| `/admin/purchases/new` | generated-template | `/admin/purchases` |
| `/admin/purchases` | generated-template | `/admin/purchases` |
| `/admin/quality-control` | generated-template | `/admin/quality-control` |
| `/admin/quality-control/reinspection` | generated-template | `/admin/quality-control/reinspection` |
| `/admin/receipts/[id]` | generated-template | `/admin/receipts/${id}` |
| `/admin/receipts` | generated-template | `/admin/receipts` |
| `/admin/refunds/[id]` | generated-template | `/admin/refunds/${id}; /admin/refunds/${id}/approve` |
| `/admin/refunds` | generated-template | `/admin/refunds` |
| `/admin/repairs/[id]/costs` | generated-template | `/admin/repairs/${id}/costs` |
| `/admin/repairs/[id]/diagnosis` | generated-template | `/admin/repairs/${id}/diagnosis` |
| `/admin/repairs/[id]` | generated-template | `/admin/repairs/${id}` |
| `/admin/repairs/[id]/parts` | generated-template | `/admin/repairs/${id}/parts` |
| `/admin/repairs/[id]/review` | generated-template | `/admin/repairs/${id}/review` |
| `/admin/repairs/new` | generated-template | `/admin/repairs` |
| `/admin/repairs` | generated-template | `/admin/repairs` |
| `/admin/replacements/[id]` | generated-template | `/admin/replacements/${id}; /admin/replacements/${id}/allocate` |
| `/admin/replacements` | generated-template | `/admin/replacements` |
| `/admin/reports/customers` | generated-template | `/admin/reports/customers` |
| `/admin/reports/exports/[id]` | generated-template | `/admin/reports/exports/${id}` |
| `/admin/reports/exports` | generated-template | `/admin/reports/exports` |
| `/admin/reports/inventory` | generated-template | `/admin/reports/inventory` |
| `/admin/reports` | generated-template | `/admin/reports` |
| `/admin/reports/profit` | generated-template | `/admin/reports/profit` |
| `/admin/reports/purchasing` | generated-template | `/admin/reports/purchasing` |
| `/admin/reports/returns` | generated-template | `/admin/reports/returns` |
| `/admin/reports/sales` | generated-template | `/admin/reports/sales` |
| `/admin/reports/warranty` | generated-template | `/admin/reports/warranty` |
| `/admin/returns/[id]/inspection` | generated-template | `/admin/returns/${id}/inspection` |
| `/admin/returns/[id]/intake` | generated-template | `/admin/returns/${id}/intake` |
| `/admin/returns/[id]` | generated-template | `/admin/returns/${id}` |
| `/admin/returns/[id]/resolution` | generated-template | `/admin/returns/${id}/resolution; /admin/returns/${id}/resolution/resolve` |
| `/admin/returns/[id]/review` | generated-template | `/admin/returns/${id}/review; /admin/returns/${id}/review/approve` |
| `/admin/returns` | generated-template | `/admin/returns` |
| `/admin/roles/[id]` | generated-template | `/admin/roles/${id}; /admin/roles/${id}/revoke-sessions` |
| `/admin/roles/new` | generated-template | `/admin/roles` |
| `/admin/roles` | generated-template | `/admin/roles` |
| `/admin/search` | generated-template | `/admin/search` |
| `/admin/service-jobs/[id]` | generated-template | `/admin/service-jobs/${id}` |
| `/admin/service-jobs` | generated-template | `/admin/service-jobs` |
| `/admin/settings/business` | generated-template | `/admin/settings/business` |
| `/admin/settings/checkout` | generated-template | `/admin/settings/checkout` |
| `/admin/settings/notifications` | generated-template | `/admin/settings/notifications` |
| `/admin/settings` | generated-template | `/admin/settings` |
| `/admin/settings/security` | generated-template | `/admin/settings/security` |
| `/admin/settings/shipping-rates/[id]` | generated-template | `/admin/settings/shipping-rates/${id}` |
| `/admin/settings/shipping-rates` | generated-template | `/admin/settings/shipping-rates` |
| `/admin/settings/shipping-zones/[id]` | generated-template | `/admin/settings/shipping-zones/${id}` |
| `/admin/settings/shipping-zones` | generated-template | `/admin/settings/shipping-zones` |
| `/admin/settings/tax` | generated-template | `/admin/settings/tax` |
| `/admin/settings/warranty` | generated-template | `/admin/settings/warranty` |
| `/admin/shipments/[id]/dispatch` | generated-template | `/admin/shipments/${id}/dispatch; /admin/shipments/${id}/dispatch/dispatch` |
| `/admin/shipments/[id]` | generated-template | `/admin/shipments/${id}` |
| `/admin/shipments/[id]/tracking` | generated-template | `/admin/shipments/${id}/tracking` |
| `/admin/shipments/new` | generated-template | `/admin/shipments` |
| `/admin/shipments` | generated-template | `/admin/shipments` |
| `/admin/staff/[id]/edit` | generated-template | `/admin/staff/${id}` |
| `/admin/staff/[id]` | generated-template | `/admin/staff/${id}; /admin/staff/${id}/revoke-sessions` |
| `/admin/staff/new` | generated-template | `/admin/staff` |
| `/admin/staff` | generated-template | `/admin/staff` |
| `/admin/supplier-payments/[id]` | generated-template | `/admin/supplier-payments/${id}; /admin/supplier-payments/${id}/post` |
| `/admin/supplier-payments/new` | generated-template | `/admin/supplier-payments` |
| `/admin/supplier-payments` | generated-template | `/admin/supplier-payments` |
| `/admin/supplier-returns/[id]` | generated-template | `/admin/supplier-returns/${id}; /admin/supplier-returns/${id}/credit` |
| `/admin/supplier-returns/new` | generated-template | `/admin/supplier-returns` |
| `/admin/supplier-returns` | generated-template | `/admin/supplier-returns` |
| `/admin/suppliers/[id]/balance` | generated-template | `/admin/suppliers/${id}/balance` |
| `/admin/suppliers/[id]/edit` | generated-template | `/admin/suppliers/${id}` |
| `/admin/suppliers/[id]` | generated-template | `/admin/suppliers/${id}` |
| `/admin/suppliers/[id]/payments` | generated-template | `/admin/suppliers/${id}/payments` |
| `/admin/suppliers/[id]/purchases` | generated-template | `/admin/suppliers/${id}/purchases` |
| `/admin/suppliers/new` | generated-template | `/admin/suppliers` |
| `/admin/suppliers` | generated-template | `/admin/suppliers` |
| `/admin/tasks` | generated-template | `/admin/tasks` |
| `/admin/tickets/[id]` | generated-template | `/admin/tickets/${id}; /admin/tickets/${id}/close` |
| `/admin/tickets/assigned` | generated-template | `/admin/tickets/assigned` |
| `/admin/tickets` | generated-template | `/admin/tickets` |
| `/admin/tickets/unassigned` | generated-template | `/admin/tickets/unassigned` |
| `/admin/variants/[id]/edit` | generated-template | `/admin/variants/${id}` |
| `/admin/variants/[id]` | generated-template | `/admin/variants/${id}` |
| `/admin/variants/new` | generated-template | `/admin/variants` |
| `/admin/variants` | generated-template | `/admin/variants` |
| `/admin/warehouses/[id]/bins` | generated-template | `/admin/warehouses/${id}/bins` |
| `/admin/warehouses/[id]/edit` | generated-template | `/admin/warehouses/${id}` |
| `/admin/warehouses/[id]` | generated-template | `/admin/warehouses/${id}` |
| `/admin/warehouses/[id]/stock` | generated-template | `/admin/warehouses/${id}/stock` |
| `/admin/warehouses/new` | generated-template | `/admin/warehouses` |
| `/admin/warehouses` | generated-template | `/admin/warehouses` |
| `/admin/warranty/claims/[id]` | generated-template | `/admin/warranty/claims/${id}` |
| `/admin/warranty/claims/[id]/resolution` | generated-template | `/admin/warranty/claims/${id}/resolution; /admin/warranty/claims/${id}/resolution/resolve` |
| `/admin/warranty/claims/[id]/review` | generated-template | `/admin/warranty/claims/${id}/review; /admin/warranty/claims/${id}/review/approve` |
| `/admin/warranty/claims` | generated-template | `/admin/warranty/claims` |
| `/admin/warranty/policies/[id]` | generated-template | `/admin/warranty/policies/${id}` |
| `/admin/warranty/policies/new` | generated-template | `/admin/warranty/policies` |
| `/admin/warranty/policies` | generated-template | `/admin/warranty/policies` |

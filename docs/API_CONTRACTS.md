# SecondBoot — API Contracts

Base URL (same-origin): `/api/v1`. Health (unversioned): `/health/live`, `/health/ready`.
Generated from the implemented routers (`backend/src/modules/*/routes.ts`) — 384
endpoints at the time of writing (303 before the Bug H backend pass of
2026-11-28; 359 after it; 377 after the mutation-audit Scope A + B passes the
same day; +5 in the Phase C frontend pass, +1 repair start in the mutation audit:
POST /auth/change-password, GET /admin/expenses/:id,
GET /admin/cod-collections/:id, GET /admin/cod-settlements/:id,
GET /admin/integrations/jobs/:id; +1 in the mutation-audit re-run:
GET /admin/service-jobs/:id, needed because the service-jobs page's Diagnose /
Complete actions address the job id while its detail view loaded the claim),
plus 2 health endpoints (`/health/live`, `/health/ready`).
Every route does real DB work; there are no stub endpoints.

## Conventions
- Response envelope: `{ "data": ..., "meta": { "total","limit","page","pages" } }`
  for collections; `{ "data": ... }` for single resources/commands.
- Errors: `{ "error": { "code","message","fieldErrors?","requestId" } }`.
  400 malformed · 401 unauthenticated · 403 forbidden (incl. `MFA_REQUIRED`) ·
  404 missing/hidden · 409 conflict or stale state · 422 domain validation ·
  429 rate limit · 503 dependency failure. No stack traces or SQL are ever returned.
- Pagination: `?limit=` (default 24, max 100) + `?page=` (offset, stable
  tie-breaker `createdAt desc, id desc`). Sort/filter fields are allow-listed per
  route; unknown query params are ignored, unknown body fields are stripped by Zod.
- Money: integer **paisa** (BDT minor units), serialized as JSON strings
  (all `BigInt` values). Never send floats for money.
- Auth: cookie session `sb_session` (HttpOnly, SameSite=Lax) + CSRF double-submit
  (`sb_csrf` cookie + `X-CSRF-Token` header) on all cookie-authenticated writes.
  `Idempotency-Key` header is **required** on `POST /checkout/orders` and
  supported on receiving/refunds/shipments.
- Optimistic concurrency: stale-sensitive PATCH/POST commands accept `version`
  in the body; mismatch → 409.

## Auth
```http
POST /api/v1/auth/register
{"email":"buyer@example.com","password":"Customer123!","fullName":"Test Buyer","phone":"01712345678"}
→ 201 {"data":{"user":{"id":"…","email":"buyer@example.com","status":"ACTIVE"},"message":"Account created. Check your email for a verification link."}}

POST /api/v1/auth/login
{"email":"owner@secondboot.test","password":"…"}
→ 200 {"data":{"user":{…},"mfaRequired":false}} + Set-Cookie: sb_session=…
→ 403 {"error":{"code":"MFA_REQUIRED","message":"Multi-factor authentication is required"}} (staff without verified MFA; a 10-min MFA-pending session is set)
POST /api/v1/auth/mfa/enroll → 201 {"data":{"otpauthUrl":"otpauth://…","secret":"…","factorId":"…"}}
POST /api/v1/auth/mfa/confirm {"code":"123456"} → 200 {"data":{"recoveryCodes":["…×10"],"message":"…"}}
POST /api/v1/auth/mfa/challenge {"code":"123456"} → 200 {"data":{"mfaVerified":true}}
GET  /api/v1/auth/me → 200 {"data":{"user":{…},"roles":["owner"]}} (never contains passwordHash)
POST /api/v1/auth/logout → 200 (session revoked, cookie cleared)
POST /api/v1/auth/forgot-password {"email":"…"} → 200 generic message (no enumeration)
POST /api/v1/auth/reset-password {"token":"…","password":"…"} → 200 (all sessions revoked)
GET  /api/v1/auth/sessions · DELETE /api/v1/auth/sessions/:id · POST /api/v1/auth/sessions/revoke-others
```

## Public catalog
```http
GET /api/v1/catalog/categories → tree (cycle-safe) or ?parentId= flat list
GET /api/v1/catalog/products?category=laptops&condition=like-new&sort=price-asc&limit=24&page=1
→ {"data":[{"id","slug","title","priceMinor":"8500000","currency":"BDT","condition":{"code":"like-new"},
   "variant":{"sku":"DL-5420-I5-16-512","trackingMode":"SERIALIZED"},
   "model":{"name":"Latitude 5420"},"brand":{"name":"Dell"},"available":true}],"meta":{…}}
GET /api/v1/catalog/products/:slug → detail: specs (typed attribute values), media, condition,
    defects/inspection summary when relevant, warranty policy version, delivery estimate
GET /api/v1/catalog/search?q=galaxy → trigram-ranked published listings (never serials/costs)
GET /api/v1/catalog/search/suggestions?q=gal&limit=8 → [{"type":"model"|"variant"|"brand","name":"…","slug":"…"}]
    prefix suggestions from published model/variant/brand names only (pg_trgm similarity
    fallback > 0.25; plain ILIKE fallback if pg_trgm is unavailable); no private data; q required (422)
GET /api/v1/catalog/collections → derived collections (no Collection model exists):
    PUBLISHED bundles (type "bundle") + currently-valid ACTIVE promotions (type "promotion") +
    top-level ACTIVE categories with ≥1 published listing (type "category").
    Each: {"id","slug","title","type","description","listingCount"}. Real derived data only —
    an empty list when nothing qualifies, never a fabricated list.
GET /api/v1/catalog/deals → [{"promotion":{id,code,title,description,discountType,discountValue,
    maxDiscountMinor,endsAt},"listings":[{…public product, "originalPriceMinor",
    "discountMinor","discountedPriceMinor"}]}] — only currently-valid ACTIVE promotions
    (inside [startsAt, endsAt]); a promotion with no rules applies to every published listing.
GET /api/v1/catalog/brands/:slug → {"brand":{…},"listings":[public products],"total":n};
    404 only when the brand slug does not exist.
GET /api/v1/content/pages → [{"slug","title","updatedAt"}] for PUBLISHED pages only (no body)
GET /api/v1/content/pages/:slug · GET /api/v1/content/blogs · GET /api/v1/content/faqs
GET /api/v1/content/homepage · GET /api/v1/content/policies/:type
```

## Cart & atomic checkout
```http
POST /api/v1/cart/items {"listingId":"…","quantity":1} → 201 (serialized quantity must be 1; quantity capped by available stock, else 409)
GET  /api/v1/cart → {"data":{"id":"…","items":[{…,"lineTotalMinor":"45000"}],"subtotalMinor":"45000"}}
POST /api/v1/checkout/quote {"cartId":"…","address":{recipient,phone,division,district,lines},"couponCode":"WELCOME10"}
→ 201 {"data":{"id":"…","subtotalMinor":"…","discountMinor":"…","shippingMinor":"6000","taxMinor":"0","totalMinor":"…","expiresAt":"…","version":1}}
POST /api/v1/checkout/orders  (header: Idempotency-Key: <unique>)
{"quoteId":"…","cartId":"…","contact":{name,email,phone},"address":{…},"paymentMethod":"COD","acceptedTermsVersion":"terms-v1"}
→ 201 {"data":{"id":"…","number":"SB-20261128-0001","status":"PLACED","paymentStatus":"UNPAID","totalMinor":"…","trackingToken":"<guest only, shown once>"}}
→ same key + same payload → 200 with the original order (replay)
→ same key + different payload → 409
→ stale/used/expired quote → 409 with a fresh quote id
→ any line unsellable → 409, whole cart rolls back (no order, no reservation)
POST /api/v1/orders/:id/payment-attempts {"method":"ONLINE_LOCAL"} → {"data":{"attemptId":"…","redirectUrl":"…"}}
GET  /api/v1/orders/guest/track?number=SB-…&token=… → order timeline (token verified by hash; wrong token → 404)
```

## Account — invoice / tracking / refunds / sessions (Bug H, 2026-11-28)
```http
GET /api/v1/account/orders/:id/invoice → {"data":{"id","number":"INV-…","status","subtotalMinor","totalMinor",
    "lines":[…],"creditNotes":[…],"orderNumber":"SB-…"}} — the immutable invoice
    snapshot checkout created for the order; 404 when no invoice was ever issued.
    Ownership-checked (another customer's order → 404, no enumeration).
GET /api/v1/account/orders/:id/tracking → {"data":{"order":{…serialized…},
    "shipments":[…courierEvents, exceptions, pick/pack…],
    "timeline":[{"label","at","kind":"order"|"shipment"|"courier"|"exception"}]}}
GET /api/v1/account/refunds → own refunds only (via payment → order → customerId)
GET /api/v1/account/refunds/:id → one own refund; another customer's refund → 404
GET /api/v1/account/sessions → alias of GET /auth/sessions (same shape, same handler)
```
Order ids in account/admin order routes accept EITHER the UUID or the public
order number (`SB-YYYYMMDD-NNNNNN`); anything else (e.g. a literal word such
as `cancellations`) 404s and never reaches Prisma — previously it 500'd.

## Admin — order queue / cancellations (Bug H, 2026-11-28)
```http
GET /api/v1/admin/orders/queue?status=PLACED → unfulfilled orders needing action
    (default PLACED/CONFIRMED/PROCESSING), oldest first (createdAt asc).
    Registered BEFORE /admin/orders/:id — the literal segment used to be
    swallowed by :id and 500 inside Prisma.
GET /api/v1/admin/orders/cancellations?status=REQUESTED → CancellationRequest rows
    with their order (number, status, totalMinor), newest first.
```

## Admin — catalog / inventory / quality / procurement / admin reads (Bug H, 2026-11-28)
All are `requireAuth` + the sibling write route's `requirePermission`
(`catalog.read`, `inventory.read`, `quality.read`, `purchasing.read`,
`admin.read`, `support.read`). Lists take `?page=&limit=` and an allow-listed
`?sort=` (`sort=title` asc, `sort=-createdAt` desc; unknown fields fall back
to the default). Filters are allow-listed per route (`status`, `search`,
`categoryId`, `brandId`, `modelId`, `groupId`, `type`, `variantId`,
`supplierId`, `poId`, `unitId`, `warehouseId`, `provider`, `jobName`).
```http
GET /api/v1/admin/categories → flat paginated list (?status=&search=)
GET /api/v1/admin/categories/tree → full tree (same shape as /catalog/categories)
GET /api/v1/admin/categories/:id → category + parent/children/assigned attributes
GET /api/v1/admin/categories/:id/attributes → CategoryAttribute rows with attribute
GET /api/v1/admin/brands · GET /api/v1/admin/brands/:id (with models)
GET /api/v1/admin/models · GET /api/v1/admin/models/:id (brand, category, variants, attribute values)
GET /api/v1/admin/variants · GET /api/v1/admin/variants/:id (model, attribute values, listings)
GET /api/v1/admin/attributes · GET /api/v1/admin/attributes/:id (group, options)
GET /api/v1/admin/attribute-groups · GET /api/v1/admin/attribute-groups/:id (with attributes)
GET /api/v1/admin/conditions · GET /api/v1/admin/conditions/:id
GET /api/v1/admin/compatibility?variantId= → mappings with both variants resolved
GET /api/v1/admin/bundles · GET /api/v1/admin/bundles/:id (items + offers)
GET /api/v1/admin/listings/:id → listing + variant/model/brand/category, condition,
    unit (id/internalCode/status only), warranty version, media, last 10 price-history rows
GET /api/v1/admin/listings/scheduled → listings with publishAt in the future
    (ListingStatus has no SCHEDULED value; scheduling is a future publishAt)
GET /api/v1/admin/warehouses/:id → warehouse + bins + unit/balance counts
GET /api/v1/admin/warehouses/:id/stock → {"data":[balances…],"meta":…,"warehouse":…,
    "units":[serialized units…],"unitsTotal":n} (balances are the paginated list;
    unit rows keep the sibling GET /admin/units/:id shape incl. receivedCost —
    admin-only, already exposed there)
GET /api/v1/admin/inspections/:id → inspection + template/items, results, defects, approvals
GET /api/v1/admin/inspections/:id/results → results with template-item key/label
GET /api/v1/admin/inspections/:id/review → read-only QC decision view:
    {inspection, summary:{total,pass,fail,na,defects}, latestApproval, canApprove}
GET /api/v1/admin/repairs · GET /api/v1/admin/repairs/:id (already existed)
GET /api/v1/admin/supplier-payments · GET /api/v1/admin/supplier-payments/:id
GET /api/v1/admin/supplier-returns · GET /api/v1/admin/supplier-returns/:id
GET /api/v1/admin/roles/:id · GET /api/v1/admin/staff/:id (no passwordHash; staff incl. warehouse scopes)
GET /api/v1/admin/tickets/:id → ticket + customer + messages with authors
GET /api/v1/admin/integrations/:provider → one IntegrationConfig (secretReference is
    an env reference such as "env:SSLCOMMERZ_STORE_ID", never a secret value)
GET /api/v1/admin/integrations/events?provider=&status= → ProviderEvents WITHOUT the
    raw payload (list only: id, provider, eventKey, payloadHash, status, verifiedAt)
GET /api/v1/admin/integrations/jobs?jobName=&status= → JobExecution rows
GET /api/v1/admin/integrations/health → read-only status: per-provider config
    (status, lastTestedAt, lastTestResult, hasSecretReference, 24h event
    counts) + latest run of each job. Never performs a live provider call.
```
Not added (no model — frontend repoints at the flat contract names instead):
no `GET /admin/grading-rules`, `/admin/barcodes`, `/admin/activity`,
`/admin/alerts`, `/admin/tasks`, `/admin/search`, `/admin/finance/*`,
`/admin/reports/*`, `/admin/cms/*` nested names, `/admin/packing`,
`/admin/picking`, `/admin/parts/*`, `/admin/marketing/*`,
`/admin/settings/*` nested names, `/admin/inventory/*` nested names,
`/admin/products/*` nested names, `/admin/orders/:id/{fulfillment,history,
payment}`, `/admin/customers/:id/{claims,orders}` — see the Bug H report.
No generic CRUD was added for ledger, movements, receipts, verified
payments or immutable history (those stay read-only lists where they exist).

## Admin — procurement / inventory / quality (representative)
```http
POST /api/v1/admin/purchase-orders {"supplierId":"…","warehouseId":"…","lines":[{"variantId":"…","orderedQty":5,"unitCost":8000000}]} → 201 {"data":{"number":"PO-2026-0001","status":"DRAFT"}}
POST /api/v1/admin/purchase-orders/:id/submit → POST …/:id/approve → POST …/:id/receive
{"warehouseId":"…","version":3,"lines":[{"purchaseOrderLineId":"…","quantity":5,"identifiers":[{"type":"SERIAL","value":"DL5420XYZ"}],"batchCode":"B-1"}]}
→ 201 goods receipt + InventoryUnit rows (serialized) or StockBatch + InventoryBalance (quantity); over-receipt → 409
POST /api/v1/admin/inspections/:id/results {"results":[{"itemId":"…","value":"pass","outcome":"PASS"}],"defects":[]}
POST /api/v1/admin/inspections/:id/approve {"grade":"A","reason":"…","version":1} → unit QC_APPROVED
POST /api/v1/admin/repairs/:id/parts {"partId":"…","quantity":1,"version":1} → 409 if part stock insufficient (never negative)
POST /api/v1/admin/listings/:id/publish {"version":2} → 200 (eligibility: required attributes, QC status, stock)
POST /api/v1/admin/adjustments {"quantityDelta":-1,"reason":"…","warehouseId":"…"} → REQUESTED; …/:id/approve posts the movement
POST /api/v1/admin/transfers {"sourceWarehouseId":"…","destinationWarehouseId":"…","lines":[…]} → …/:id/dispatch → …/:id/receive
```

## Payments / fulfillment / after-sales (representative)
```http
POST /api/v1/webhooks/payments/:provider  (no auth; provider signature verified where supported)
→ 200 {"received":true} / {"received":true,"duplicate":true} (ProviderEvent dedup by eventKey)
POST /api/v1/admin/refunds {"paymentId":"…","items":[{"orderItemId":"…","qty":1,"amountMinor":45000}],"reason":"…"} → 201 PENDING_APPROVAL
POST /api/v1/admin/refunds/:id/approve → COMPLETED (local adapter) / 422 for sslcommerz (no refund API — manual workflow)
POST /api/v1/admin/shipments {"orderId":"…","warehouseId":"…","items":[{"orderItemId":"…","quantity":1}]} → …/:id/pick → …/:id/pack → …/:id/dispatch
POST /api/v1/webhooks/couriers/:provider → CourierEvent persisted, shipment status advanced
POST /api/v1/account/returns {"orderId":"…","items":[{"orderItemId":"…","quantity":1,"reason":"…","requestedResolution":"REFUND"}]}
POST /api/v1/account/warranty-claims {"orderItemId":"…","issue":"…"} → 422 {eligible:false, reason} when out of entitlement window
```

## Files
```http
POST /api/v1/files/uploads {"purpose":"listing","contentType":"image/jpeg","size":123456,"checksum":"<sha256 hex>"} → 201 {"data":{"uploadId":"…","key":"…","uploadUrl":"…","expiresAt":"…"}}
PUT  /api/v1/files/:id/content (raw bytes, HMAC upload URL) → POST /api/v1/files/:id/complete → READY / REJECTED
GET  /api/v1/files/:id/download → 15-min HMAC URL (owner or files.read staff only)
```

## Pricing (module `pricing`)
`GET /admin/prices`, `GET /admin/price-history?listingId=`, `GET|POST /admin/promotions`,
`POST /admin/promotions/:id/activate|deactivate|schedule`, `GET|POST /admin/coupons`,
`PATCH /admin/coupons/:id`, `POST /admin/coupons/:id/deactivate`,
`GET /admin/coupons/:id/redemptions`. Coupon redemption is atomic
(conditional `usedCount` increment, `usedCount < usageLimit`) via
`redeemCouponAtomic`, which checkout calls inside the order transaction, so a
redemption rolls back with a failed order and can never double-redeem.
Coupons carry an optional `perCustomerLimit` (NULL = no per-customer cap;
guests cannot be keyed per-customer, so the cap applies to authenticated
customers only). `WELCOME10` is seeded with `perCustomerLimit: 1` (first-order
coupon). PriceHistory rows are written by the catalog listing-price update
(`PATCH /admin/listings/:id` with a changed `priceMinor`): `priceMinor` (new),
`previousPriceMinor` (old), `changedById` (actor), `reason`, `effectiveAt`.
Promotion eligibility (used by `/catalog/deals` and collections): a promotion
is currently valid when ACTIVE and inside `[startsAt, endsAt]` (NULL ends are
open). `PromotionRule` convention (no rule reader existed before 2026-11-28):
CATEGORY `ruleValue` = category slug, VARIANT `ruleValue` = variant SKU,
MIN_QTY rules do not restrict eligibility; a promotion with no rules applies
to every published listing. Discount: PERCENT via `percentOf` (half-up),
FIXED as paisa, capped by `maxDiscountMinor` and by the listing price itself.
Lapsed ACTIVE promotions/coupons past `endsAt` are flipped to EXPIRED by the
`expirePromotionsAndCoupons` sweeper (hourly BullMQ `expire-promotions` job,
also in the worker's in-process periodic run).

## Endpoint inventory

Regenerated from the routers with `scripts/gen-route-inventory.py` — 384 (+2 health = 386) endpoints + 2 health endpoints (`/health/live`, `/health/ready`).

| Method | Path | Module |
|---|---|---|
| `GET` | `/api/v1/account/addresses` | crm |
| `POST` | `/api/v1/account/addresses` | crm |
| `GET` | `/api/v1/account/addresses/:id` | crm |
| `PATCH` | `/api/v1/account/addresses/:id` | crm |
| `DELETE` | `/api/v1/account/addresses/:id` | crm |
| `GET` | `/api/v1/account/notifications` | crm |
| `POST` | `/api/v1/account/notifications/:id/read` | crm |
| `GET` | `/api/v1/account/orders` | orders |
| `GET` | `/api/v1/account/orders/:id` | orders |
| `POST` | `/api/v1/account/orders/:id/cancel` | orders |
| `GET` | `/api/v1/account/orders/:id/invoice` | orders |
| `GET` | `/api/v1/account/orders/:id/tracking` | orders |
| `POST` | `/api/v1/account/orders/cancel` | orders |
| `GET` | `/api/v1/account/preferences` | crm |
| `PATCH` | `/api/v1/account/preferences` | crm |
| `GET` | `/api/v1/account/profile` | crm |
| `PATCH` | `/api/v1/account/profile` | crm |
| `GET` | `/api/v1/account/refunds` | orders |
| `GET` | `/api/v1/account/refunds/:id` | orders |
| `GET` | `/api/v1/account/returns` | after-sales |
| `POST` | `/api/v1/account/returns` | after-sales |
| `GET` | `/api/v1/account/returns/:id` | after-sales |
| `GET` | `/api/v1/account/sessions` | orders |
| `GET` | `/api/v1/account/tickets` | crm |
| `POST` | `/api/v1/account/tickets` | crm |
| `GET` | `/api/v1/account/tickets/:id` | crm |
| `POST` | `/api/v1/account/tickets/:id/messages` | crm |
| `GET` | `/api/v1/account/warranty-claims` | after-sales |
| `POST` | `/api/v1/account/warranty-claims` | after-sales |
| `GET` | `/api/v1/account/wishlist` | crm |
| `POST` | `/api/v1/account/wishlist` | crm |
| `DELETE` | `/api/v1/account/wishlist/:listingId` | crm |
| `GET` | `/api/v1/admin/adjustments` | inventory |
| `POST` | `/api/v1/admin/adjustments` | inventory |
| `GET` | `/api/v1/admin/adjustments/:id` | inventory |
| `POST` | `/api/v1/admin/adjustments/:id/approve` | inventory |
| `POST` | `/api/v1/admin/adjustments/:id/reject` | inventory |
| `GET` | `/api/v1/admin/attribute-groups` | catalog |
| `POST` | `/api/v1/admin/attribute-groups` | catalog |
| `GET` | `/api/v1/admin/attribute-groups/:id` | catalog |
| `GET` | `/api/v1/admin/attributes` | catalog |
| `POST` | `/api/v1/admin/attributes` | catalog |
| `GET` | `/api/v1/admin/attributes/:id` | catalog |
| `PATCH` | `/api/v1/admin/attributes/:id` | catalog |
| `GET` | `/api/v1/admin/audit-logs` | admin |
| `GET` | `/api/v1/admin/balances` | inventory |
| `GET` | `/api/v1/admin/banners` | cms |
| `POST` | `/api/v1/admin/banners` | cms |
| `GET` | `/api/v1/admin/banners/:id` | cms |
| `PATCH` | `/api/v1/admin/banners/:id` | cms |
| `POST` | `/api/v1/admin/banners/:id/publish` | cms |
| `POST` | `/api/v1/admin/banners/:id/unpublish` | cms |
| `GET` | `/api/v1/admin/batches` | inventory |
| `POST` | `/api/v1/admin/batches` | inventory |
| `GET` | `/api/v1/admin/blog-categories` | cms |
| `POST` | `/api/v1/admin/blog-categories` | cms |
| `GET` | `/api/v1/admin/blog-categories/:id` | cms |
| `GET` | `/api/v1/admin/blogs` | cms |
| `POST` | `/api/v1/admin/blogs` | cms |
| `GET` | `/api/v1/admin/blogs/:id` | cms |
| `PATCH` | `/api/v1/admin/blogs/:id` | cms |
| `POST` | `/api/v1/admin/blogs/:id/publish` | cms |
| `GET` | `/api/v1/admin/brands` | catalog |
| `POST` | `/api/v1/admin/brands` | catalog |
| `GET` | `/api/v1/admin/brands/:id` | catalog |
| `PATCH` | `/api/v1/admin/brands/:id` | catalog |
| `GET` | `/api/v1/admin/bundles` | catalog |
| `POST` | `/api/v1/admin/bundles` | catalog |
| `GET` | `/api/v1/admin/bundles/:id` | catalog |
| `GET` | `/api/v1/admin/categories` | catalog |
| `POST` | `/api/v1/admin/categories` | catalog |
| `GET` | `/api/v1/admin/categories/:id` | catalog |
| `PATCH` | `/api/v1/admin/categories/:id` | catalog |
| `POST` | `/api/v1/admin/categories/:id/archive` | catalog |
| `GET` | `/api/v1/admin/categories/:id/attributes` | catalog |
| `POST` | `/api/v1/admin/categories/:id/attributes` | catalog |
| `GET` | `/api/v1/admin/categories/tree` | catalog |
| `GET` | `/api/v1/admin/cod-collections` | fulfillment |
| `GET` | `/api/v1/admin/cod-collections/:id` | fulfillment |
| `POST` | `/api/v1/admin/cod-collections/:id/collect` | fulfillment |
| `GET` | `/api/v1/admin/cod-settlements` | fulfillment |
| `POST` | `/api/v1/admin/cod-settlements` | fulfillment |
| `GET` | `/api/v1/admin/cod-settlements/:id` | fulfillment |
| `POST` | `/api/v1/admin/cod-settlements/:id/reconcile` | fulfillment |
| `GET` | `/api/v1/admin/compatibility` | catalog |
| `POST` | `/api/v1/admin/compatibility` | catalog |
| `GET` | `/api/v1/admin/conditions` | catalog |
| `POST` | `/api/v1/admin/conditions` | catalog |
| `GET` | `/api/v1/admin/conditions/:id` | catalog |
| `GET` | `/api/v1/admin/counts` | inventory |
| `POST` | `/api/v1/admin/counts` | inventory |
| `GET` | `/api/v1/admin/counts/:id` | inventory |
| `POST` | `/api/v1/admin/counts/:id/approve` | inventory |
| `POST` | `/api/v1/admin/counts/:id/complete` | inventory |
| `GET` | `/api/v1/admin/coupons` | pricing |
| `POST` | `/api/v1/admin/coupons` | pricing |
| `GET` | `/api/v1/admin/coupons/:id` | pricing |
| `PATCH` | `/api/v1/admin/coupons/:id` | pricing |
| `POST` | `/api/v1/admin/coupons/:id/deactivate` | pricing |
| `GET` | `/api/v1/admin/coupons/:id/redemptions` | pricing |
| `GET` | `/api/v1/admin/credit-notes` | finance |
| `POST` | `/api/v1/admin/credit-notes` | finance |
| `GET` | `/api/v1/admin/customers` | crm |
| `GET` | `/api/v1/admin/customers/:id` | crm |
| `GET` | `/api/v1/admin/customers/:id/notes` | crm |
| `POST` | `/api/v1/admin/customers/:id/notes` | crm |
| `GET` | `/api/v1/admin/expenses` | finance |
| `POST` | `/api/v1/admin/expenses` | finance |
| `GET` | `/api/v1/admin/expenses/:id` | finance |
| `POST` | `/api/v1/admin/expenses/:id/approve` | finance |
| `POST` | `/api/v1/admin/expenses/:id/reject` | finance |
| `GET` | `/api/v1/admin/export-jobs` | finance |
| `POST` | `/api/v1/admin/export-jobs` | finance |
| `GET` | `/api/v1/admin/export-jobs/:id/download` | finance |
| `GET` | `/api/v1/admin/faqs` | cms |
| `POST` | `/api/v1/admin/faqs` | cms |
| `GET` | `/api/v1/admin/faqs/:id` | cms |
| `PATCH` | `/api/v1/admin/faqs/:id` | cms |
| `GET` | `/api/v1/admin/feature-flags` | admin |
| `PATCH` | `/api/v1/admin/feature-flags/:key` | admin |
| `GET` | `/api/v1/admin/finance/supplier-balances` | finance |
| `GET` | `/api/v1/admin/financial-periods` | finance |
| `POST` | `/api/v1/admin/financial-periods` | finance |
| `POST` | `/api/v1/admin/financial-periods/:id/close` | finance |
| `GET` | `/api/v1/admin/inspection-templates` | quality |
| `POST` | `/api/v1/admin/inspection-templates` | quality |
| `GET` | `/api/v1/admin/inspection-templates/:id` | quality |
| `GET` | `/api/v1/admin/inspections` | quality |
| `POST` | `/api/v1/admin/inspections` | quality |
| `GET` | `/api/v1/admin/inspections/:id` | quality |
| `POST` | `/api/v1/admin/inspections/:id/approve` | quality |
| `POST` | `/api/v1/admin/inspections/:id/reinspect` | quality |
| `GET` | `/api/v1/admin/inspections/:id/results` | quality |
| `POST` | `/api/v1/admin/inspections/:id/results` | quality |
| `GET` | `/api/v1/admin/inspections/:id/review` | quality |
| `POST` | `/api/v1/admin/inspections/:id/start` | quality |
| `GET` | `/api/v1/admin/integrations` | admin |
| `GET` | `/api/v1/admin/integrations/:provider` | admin |
| `PATCH` | `/api/v1/admin/integrations/:provider` | admin |
| `POST` | `/api/v1/admin/integrations/:provider/test` | admin |
| `GET` | `/api/v1/admin/integrations/events` | admin |
| `GET` | `/api/v1/admin/integrations/health` | admin |
| `GET` | `/api/v1/admin/integrations/jobs` | admin |
| `GET` | `/api/v1/admin/integrations/jobs/:id` | admin |
| `GET` | `/api/v1/admin/invoices` | finance |
| `GET` | `/api/v1/admin/invoices/:id` | finance |
| `POST` | `/api/v1/admin/invoices/:id/issue` | finance |
| `GET` | `/api/v1/admin/jobs` | admin |
| `POST` | `/api/v1/admin/jobs/:name/retry` | admin |
| `GET` | `/api/v1/admin/ledger/accounts` | finance |
| `POST` | `/api/v1/admin/ledger/accounts` | finance |
| `GET` | `/api/v1/admin/ledger/journals` | finance |
| `POST` | `/api/v1/admin/ledger/journals` | finance |
| `POST` | `/api/v1/admin/ledger/journals/:id/post` | finance |
| `POST` | `/api/v1/admin/ledger/journals/:id/reverse` | finance |
| `GET` | `/api/v1/admin/listings` | catalog |
| `POST` | `/api/v1/admin/listings` | catalog |
| `GET` | `/api/v1/admin/listings/:id` | catalog |
| `PATCH` | `/api/v1/admin/listings/:id` | catalog |
| `POST` | `/api/v1/admin/listings/:id/archive` | catalog |
| `POST` | `/api/v1/admin/listings/:id/publish` | catalog |
| `POST` | `/api/v1/admin/listings/:id/unpublish` | catalog |
| `GET` | `/api/v1/admin/listings/scheduled` | catalog |
| `GET` | `/api/v1/admin/models` | catalog |
| `POST` | `/api/v1/admin/models` | catalog |
| `GET` | `/api/v1/admin/models/:id` | catalog |
| `PATCH` | `/api/v1/admin/models/:id` | catalog |
| `POST` | `/api/v1/admin/models/:id/attributes` | catalog |
| `GET` | `/api/v1/admin/movements` | inventory |
| `GET` | `/api/v1/admin/notification-templates` | cms |
| `POST` | `/api/v1/admin/notification-templates` | cms |
| `GET` | `/api/v1/admin/notification-templates/:id` | cms |
| `GET` | `/api/v1/admin/orders` | orders |
| `GET` | `/api/v1/admin/orders/:id` | orders |
| `POST` | `/api/v1/admin/orders/:id/cancel` | orders |
| `POST` | `/api/v1/admin/orders/:id/confirm` | orders |
| `POST` | `/api/v1/admin/orders/:id/status` | orders |
| `GET` | `/api/v1/admin/orders/cancellations` | orders |
| `GET` | `/api/v1/admin/orders/queue` | orders |
| `GET` | `/api/v1/admin/pages` | cms |
| `POST` | `/api/v1/admin/pages` | cms |
| `GET` | `/api/v1/admin/pages/:id` | cms |
| `PATCH` | `/api/v1/admin/pages/:id` | cms |
| `POST` | `/api/v1/admin/pages/:id/publish` | cms |
| `GET` | `/api/v1/admin/parts` | quality |
| `POST` | `/api/v1/admin/parts` | quality |
| `GET` | `/api/v1/admin/parts/:id` | quality |
| `PATCH` | `/api/v1/admin/parts/:id` | quality |
| `POST` | `/api/v1/admin/parts/:id/stock` | quality |
| `GET` | `/api/v1/admin/payments` | payments |
| `GET` | `/api/v1/admin/payments/:id` | payments |
| `POST` | `/api/v1/admin/payments/:id/reconcile` | payments |
| `GET` | `/api/v1/admin/permissions` | admin |
| `GET` | `/api/v1/admin/policy-versions` | cms |
| `POST` | `/api/v1/admin/policy-versions` | cms |
| `GET` | `/api/v1/admin/policy-versions/:id` | cms |
| `GET` | `/api/v1/admin/price-history` | pricing |
| `GET` | `/api/v1/admin/prices` | pricing |
| `GET` | `/api/v1/admin/promotions` | pricing |
| `POST` | `/api/v1/admin/promotions` | pricing |
| `GET` | `/api/v1/admin/promotions/:id` | pricing |
| `PATCH` | `/api/v1/admin/promotions/:id` | pricing |
| `POST` | `/api/v1/admin/promotions/:id/activate` | pricing |
| `POST` | `/api/v1/admin/promotions/:id/deactivate` | pricing |
| `POST` | `/api/v1/admin/promotions/:id/schedule` | pricing |
| `GET` | `/api/v1/admin/purchase-orders` | procurement |
| `POST` | `/api/v1/admin/purchase-orders` | procurement |
| `GET` | `/api/v1/admin/purchase-orders/:id` | procurement |
| `PATCH` | `/api/v1/admin/purchase-orders/:id` | procurement |
| `POST` | `/api/v1/admin/purchase-orders/:id/approve` | procurement |
| `POST` | `/api/v1/admin/purchase-orders/:id/cancel` | procurement |
| `POST` | `/api/v1/admin/purchase-orders/:id/receive` | procurement |
| `POST` | `/api/v1/admin/purchase-orders/:id/submit` | procurement |
| `GET` | `/api/v1/admin/receipts` | procurement |
| `GET` | `/api/v1/admin/receipts/:id` | procurement |
| `GET` | `/api/v1/admin/redirects` | cms |
| `POST` | `/api/v1/admin/redirects` | cms |
| `GET` | `/api/v1/admin/redirects/:id` | cms |
| `GET` | `/api/v1/admin/refunds` | payments |
| `POST` | `/api/v1/admin/refunds` | payments |
| `GET` | `/api/v1/admin/refunds/:id` | payments |
| `POST` | `/api/v1/admin/refunds/:id/approve` | payments |
| `POST` | `/api/v1/admin/refunds/:id/reject` | payments |
| `GET` | `/api/v1/admin/repairs` | quality |
| `POST` | `/api/v1/admin/repairs` | quality |
| `GET` | `/api/v1/admin/repairs/:id` | quality |
| `POST` | `/api/v1/admin/repairs/:id/approve` | quality |
| `POST` | `/api/v1/admin/repairs/:id/close` | quality |
| `POST` | `/api/v1/admin/repairs/:id/complete` | quality |
| `POST` | `/api/v1/admin/repairs/:id/diagnose` | quality |
| `POST` | `/api/v1/admin/repairs/:id/parts` | quality |
| `POST` | `/api/v1/admin/repairs/:id/start` | quality |
| `GET` | `/api/v1/admin/reports/margins` | finance |
| `GET` | `/api/v1/admin/reports/summary` | finance |
| `GET` | `/api/v1/admin/reservations` | inventory |
| `POST` | `/api/v1/admin/reservations/:id/release` | inventory |
| `GET` | `/api/v1/admin/returns` | after-sales |
| `GET` | `/api/v1/admin/returns/:id` | after-sales |
| `POST` | `/api/v1/admin/returns/:id/approve` | after-sales |
| `POST` | `/api/v1/admin/returns/:id/close` | after-sales |
| `POST` | `/api/v1/admin/returns/:id/inspect` | after-sales |
| `POST` | `/api/v1/admin/returns/:id/pickup` | after-sales |
| `POST` | `/api/v1/admin/returns/:id/receive` | after-sales |
| `POST` | `/api/v1/admin/returns/:id/reject` | after-sales |
| `POST` | `/api/v1/admin/returns/:id/resolve` | after-sales |
| `POST` | `/api/v1/admin/returns/:id/review` | after-sales |
| `GET` | `/api/v1/admin/roles` | admin |
| `POST` | `/api/v1/admin/roles` | admin |
| `GET` | `/api/v1/admin/roles/:id` | admin |
| `PATCH` | `/api/v1/admin/roles/:id/permissions` | admin |
| `GET` | `/api/v1/admin/seo` | cms |
| `POST` | `/api/v1/admin/seo` | cms |
| `GET` | `/api/v1/admin/service-jobs/:id` | after-sales |
| `POST` | `/api/v1/admin/service-jobs/:id/complete` | after-sales |
| `POST` | `/api/v1/admin/service-jobs/:id/diagnose` | after-sales |
| `GET` | `/api/v1/admin/settings` | admin |
| `PATCH` | `/api/v1/admin/settings` | admin |
| `GET` | `/api/v1/admin/shipments` | fulfillment |
| `POST` | `/api/v1/admin/shipments` | fulfillment |
| `GET` | `/api/v1/admin/shipments/:id` | fulfillment |
| `POST` | `/api/v1/admin/shipments/:id/delivered` | fulfillment |
| `POST` | `/api/v1/admin/shipments/:id/dispatch` | fulfillment |
| `POST` | `/api/v1/admin/shipments/:id/exception` | fulfillment |
| `POST` | `/api/v1/admin/shipments/:id/pack` | fulfillment |
| `POST` | `/api/v1/admin/shipments/:id/pick` | fulfillment |
| `GET` | `/api/v1/admin/shipping-zones` | admin |
| `POST` | `/api/v1/admin/shipping-zones` | admin |
| `GET` | `/api/v1/admin/shipping-zones/:id/rates` | admin |
| `POST` | `/api/v1/admin/shipping-zones/:id/rates` | admin |
| `GET` | `/api/v1/admin/staff` | admin |
| `POST` | `/api/v1/admin/staff` | admin |
| `GET` | `/api/v1/admin/staff/:id` | admin |
| `PATCH` | `/api/v1/admin/staff/:id` | admin |
| `POST` | `/api/v1/admin/staff/:id/revoke-sessions` | admin |
| `PATCH` | `/api/v1/admin/staff/:id/roles` | admin |
| `GET` | `/api/v1/admin/supplier-payments` | procurement |
| `POST` | `/api/v1/admin/supplier-payments` | procurement |
| `GET` | `/api/v1/admin/supplier-payments/:id` | procurement |
| `GET` | `/api/v1/admin/supplier-returns` | procurement |
| `POST` | `/api/v1/admin/supplier-returns` | procurement |
| `GET` | `/api/v1/admin/supplier-returns/:id` | procurement |
| `GET` | `/api/v1/admin/suppliers` | procurement |
| `POST` | `/api/v1/admin/suppliers` | procurement |
| `GET` | `/api/v1/admin/suppliers/:id` | procurement |
| `PATCH` | `/api/v1/admin/suppliers/:id` | procurement |
| `GET` | `/api/v1/admin/tickets` | crm |
| `GET` | `/api/v1/admin/tickets/:id` | crm |
| `POST` | `/api/v1/admin/tickets/:id/assign` | crm |
| `POST` | `/api/v1/admin/tickets/:id/close` | crm |
| `POST` | `/api/v1/admin/tickets/:id/reopen` | crm |
| `POST` | `/api/v1/admin/tickets/:id/reply` | crm |
| `GET` | `/api/v1/admin/transfers` | inventory |
| `POST` | `/api/v1/admin/transfers` | inventory |
| `GET` | `/api/v1/admin/transfers/:id` | inventory |
| `POST` | `/api/v1/admin/transfers/:id/dispatch` | inventory |
| `POST` | `/api/v1/admin/transfers/:id/receive` | inventory |
| `GET` | `/api/v1/admin/units` | inventory |
| `POST` | `/api/v1/admin/units` | inventory |
| `GET` | `/api/v1/admin/units/:id` | inventory |
| `PATCH` | `/api/v1/admin/units/:id` | inventory |
| `POST` | `/api/v1/admin/units/:id/attributes` | catalog |
| `POST` | `/api/v1/admin/units/:id/status` | inventory |
| `GET` | `/api/v1/admin/variants` | catalog |
| `POST` | `/api/v1/admin/variants` | catalog |
| `GET` | `/api/v1/admin/variants/:id` | catalog |
| `PATCH` | `/api/v1/admin/variants/:id` | catalog |
| `POST` | `/api/v1/admin/variants/:id/attributes` | catalog |
| `GET` | `/api/v1/admin/warehouses` | inventory |
| `POST` | `/api/v1/admin/warehouses` | inventory |
| `GET` | `/api/v1/admin/warehouses/:id` | inventory |
| `PATCH` | `/api/v1/admin/warehouses/:id` | inventory |
| `GET` | `/api/v1/admin/warehouses/:id/bins` | inventory |
| `POST` | `/api/v1/admin/warehouses/:id/bins` | inventory |
| `GET` | `/api/v1/admin/warehouses/:id/stock` | inventory |
| `GET` | `/api/v1/admin/warranty-claims` | after-sales |
| `GET` | `/api/v1/admin/warranty-claims/:id` | after-sales |
| `POST` | `/api/v1/admin/warranty-claims/:id/approve` | after-sales |
| `POST` | `/api/v1/admin/warranty-claims/:id/reject` | after-sales |
| `POST` | `/api/v1/admin/warranty-claims/:id/resolve` | after-sales |
| `POST` | `/api/v1/admin/warranty-claims/:id/review` | after-sales |
| `GET` | `/api/v1/admin/warranty-policies` | after-sales |
| `POST` | `/api/v1/admin/warranty-policies` | after-sales |
| `POST` | `/api/v1/admin/warranty-policies/:id/versions` | after-sales |
| `POST` | `/api/v1/auth/change-password` | auth |
| `POST` | `/api/v1/auth/forgot-password` | auth |
| `POST` | `/api/v1/auth/login` | auth |
| `POST` | `/api/v1/auth/logout` | auth |
| `GET` | `/api/v1/auth/me` | auth |
| `POST` | `/api/v1/auth/mfa/challenge` | auth |
| `POST` | `/api/v1/auth/mfa/confirm` | auth |
| `POST` | `/api/v1/auth/mfa/enroll` | auth |
| `POST` | `/api/v1/auth/recovery` | auth |
| `POST` | `/api/v1/auth/register` | auth |
| `POST` | `/api/v1/auth/resend-verification` | auth |
| `POST` | `/api/v1/auth/reset-password` | auth |
| `GET` | `/api/v1/auth/sessions` | auth |
| `DELETE` | `/api/v1/auth/sessions/:id` | auth |
| `POST` | `/api/v1/auth/sessions/revoke-others` | auth |
| `POST` | `/api/v1/auth/verify-email` | auth |
| `GET` | `/api/v1/cart` | cart |
| `POST` | `/api/v1/cart/items` | cart |
| `PATCH` | `/api/v1/cart/items/:id` | cart |
| `DELETE` | `/api/v1/cart/items/:id` | cart |
| `POST` | `/api/v1/cart/merge` | cart |
| `GET` | `/api/v1/catalog/attributes` | catalog |
| `GET` | `/api/v1/catalog/brands` | catalog |
| `GET` | `/api/v1/catalog/brands/:slug` | catalog |
| `GET` | `/api/v1/catalog/bundles` | catalog |
| `GET` | `/api/v1/catalog/bundles/:slug` | catalog |
| `GET` | `/api/v1/catalog/categories` | catalog |
| `GET` | `/api/v1/catalog/categories/:slug` | catalog |
| `GET` | `/api/v1/catalog/collections` | catalog |
| `GET` | `/api/v1/catalog/collections/:slug` | catalog |
| `GET` | `/api/v1/catalog/compatibility/:variantId` | catalog |
| `GET` | `/api/v1/catalog/conditions` | catalog |
| `GET` | `/api/v1/catalog/deals` | catalog |
| `GET` | `/api/v1/catalog/deals/:slug` | catalog |
| `GET` | `/api/v1/catalog/models` | catalog |
| `GET` | `/api/v1/catalog/offers/:id` | catalog |
| `GET` | `/api/v1/catalog/products` | catalog |
| `GET` | `/api/v1/catalog/products/:slug` | catalog |
| `GET` | `/api/v1/catalog/search` | catalog |
| `GET` | `/api/v1/catalog/search/suggestions` | catalog |
| `GET` | `/api/v1/catalog/variants` | catalog |
| `POST` | `/api/v1/checkout/orders` | checkout |
| `POST` | `/api/v1/checkout/quote` | checkout |
| `GET` | `/api/v1/content/blogs` | cms |
| `GET` | `/api/v1/content/blogs/:slug` | cms |
| `GET` | `/api/v1/content/faqs` | cms |
| `GET` | `/api/v1/content/faqs/:slug` | cms |
| `GET` | `/api/v1/content/homepage` | cms |
| `GET` | `/api/v1/content/navigation` | cms |
| `GET` | `/api/v1/content/pages` | cms |
| `GET` | `/api/v1/content/pages/:slug` | cms |
| `GET` | `/api/v1/content/policies/:type` | cms |
| `POST` | `/api/v1/files/:id/complete` | files |
| `GET` | `/api/v1/files/:id/content` | files |
| `PUT` | `/api/v1/files/:id/content` | files |
| `GET` | `/api/v1/files/:id/download` | files |
| `POST` | `/api/v1/files/uploads` | files |
| `POST` | `/api/v1/orders/:id/payment-attempts` | orders |
| `GET` | `/api/v1/orders/guest/track` | orders |
| `POST` | `/api/v1/webhooks/couriers/:provider` | fulfillment |
| `POST` | `/api/v1/webhooks/payments/:provider` | payments |

# SecondBoot — Implementation Plan (backend)

## Milestones (spec §12)
| Milestone | Status | Evidence |
|---|---|---|
| M0 Greenfield initialization | Done 2026-11-28 | Repo, pnpm workspace, `.env.example`, Compose, decisions (docs/DECISIONS.md) |
| M1 Foundation | Done 2026-11-28 | Express app, Prisma 7 + adapter, auth/RBAC/MFA, CSRF, health, worker/outbox; `tsc` + tests (see TESTING.md) |
| M2 Dynamic PIM | Done 2026-11-28 | Categories tree + cycle check, attributes, models/variants, conditions, listings + publish eligibility, search (pg_trgm) |
| M3 Procurement/inventory | Done 2026-11-28 | Suppliers, PO lifecycle, partial receiving, serialized + quantity stock, counts/adjustments/transfers |
| M4 QC/repair/publication | Done 2026-11-28 | Versioned inspection templates, inspections, defects, QC approval, repairs + atomic part consumption, listing publish |
| M5 Storefront/customer | Done (API) 2026-11-28 | Catalog/search, cart, quote, atomic mixed-cart checkout, guest tracking, account/wishlist/addresses |
| M6 Payments/fulfillment | Done 2026-11-28 | Local + COD + SSLCommerz (sandbox, not live-verified) adapters, webhooks + dedup, shipments, COD settlements |
| M7 After-sales | Done 2026-11-28 | Returns, warranty claims + entitlement check, service jobs, replacement allocation, refunds |
| M8 Owner operations | Done 2026-11-28 | Finance journals/reports/exports, CRM/support, CMS, roles/audit/settings, integrations, jobs, feature flags |
| M9 Release | Done (backend) 2026-11-28 | Full verification run green (see TESTING.md Results): tsc 0 errors, `pnpm build` green, 28/28 tests, clean-DB migrate 153 tables, MFA fix verified live via curl; frontend integration by the frontend agent |

## Verification run — 2026-11-28 (final, +06)
Exact commands, all run from the repo:
- `cd backend && npx tsc -p tsconfig.json --noEmit` → **0 errors**; `npx tsc -p tsconfig.seed.json --noEmit` → **0 errors**.
- `pnpm build` → **green** (Prisma generate + tsc emit; `dist/server.js` boots, `/health/live` + `/health/ready` 200, real catalog data served). Note: the build script now exports `PRISMA_SCHEMA_ENGINE_BINARY` conditionally (see below).
- `pnpm --filter @secondboot/backend test` → **28/28 passed** (17 unit + 11 integration, 2 files, ~54s).
- Clean-DB check: `secondboot_test` dropped/recreated → `pnpm db:migrate` → **153 tables, all migrations applied**.
- `npx tsx prisma/seed.ts` (standalone, no env export needed) → idempotent; dev counts in TESTING.md.
- `pnpm install` — backend deps installed (incl. `dotenv`, added 2026-11-28: `env.ts` and the seed both import `dotenv/config`, but the package was missing until then, which failed the integration suite at import time).
- `pnpm lint` — the `lint` script falls back to `tsc --noEmit` (no eslint config is shipped; tsc is the lint gate and is clean).
- Endpoints implemented: **303 API routes + 2 health = 305** (see API_CONTRACTS.md inventory; pricing module = 15 routes, all RBAC-guarded).

## Dependency order followed
Schema → libs (money/phone/IMEI/state machines) → auth/RBAC → catalog →
inventory/procurement → quality → cart/checkout (atomic) → payments/fulfillment →
after-sales → finance/CRM/CMS/admin → seed → tests → docs.

## Key decisions (see docs/DECISIONS.md ADR-001…010 + docs/SECURITY.md)
- Prisma 7 requires a driver adapter (`@prisma/adapter-pg` + `pg` Pool); the
  CLI schema-engine binary must be fetched with curl (Node TLS via the egress
  proxy resets) into `~/.cache/prisma-engines/schema-engine`.
- `z.coerce.boolean()` is banned (parses `"false"` as true); env booleans use the
  enum-transform pattern.
- Money is integer paisa everywhere; bigint serializes as a JSON string.
- Checkout is one transaction with deterministic lock order, conditional
  unit/balance updates, idempotency scoped to actor/guest + payload hash.
- `authenticate` middleware is mounted globally in `app.ts` (it never throws;
  `requireAuth`/`requirePermission` enforce). CSRF double-submit is mounted
  globally (`csrfVerify`); webhooks + HMAC file URLs are exempt.
- Module routers carry their full path under `/api/v1`, except `auth`
  (`/api/v1/auth/*`) and `files` (`/api/v1/files/*`), which are mounted on prefixes.

## Fix pass — 2026-11-28 (backend gaps closed, 28 → 37 tests)
All six items from the "Open items / known gaps" list below were fixed in
this pass; the gaps are struck through in place with their evidence. New
migration `20261128133000_price_history_and_coupon_limits` (PriceHistory
`previousPriceMinor` + `effectiveAt`; Coupon `perCustomerLimit`). Endpoints
298 → 303 (+5). `npx tsc` 0 errors, `pnpm build` green, `pnpm test` **37/37**
(17 unit + 20 integration), live curl smoke of all new endpoints on port
4000 — full evidence in docs/TESTING.md ("Fix-pass full run", "Live smoke",
"Environment restore") and docs/API_CONTRACTS.md.

## Fix pass — Bug H backend (2026-11-28)
Backend half of the manual-crawl Bug H (docs/MANUAL_TEST.md §"Bug H"):
+45 endpoints (303 → **348** + 2 health), `pnpm test` 39 → **44**
(17 unit + 27 integration, incl. 5 new Bug H tests), `npx tsc` 0 errors,
`pnpm build` green, live curl smoke on :4001 (see the Bug H report).
- **Reads added** (same RBAC as sibling writes, `?page=&limit=`, allow-listed
  `?sort=`/filters; new shared helpers `src/lib/admin-read.ts`): admin
  categories (+tree, +:id, +:id/attributes), brands, models, variants,
  attributes, attribute-groups, conditions, compatibility, bundles,
  listings/:id + listings/scheduled (future `publishAt`; no SCHEDULED enum
  value exists), warehouses/:id + :id/stock, inspections/:id + :id/results +
  :id/review (read-only QC view), repairs list, supplier-payments +
  supplier-returns (list+detail), roles/:id, staff/:id, tickets/:id,
  integrations/:provider + /events + /jobs + /health (read-only, never a
  live provider call); account orders/:id/invoice + :id/tracking,
  account/refunds (+:id), account/sessions (alias of /auth/sessions).
  Order ids accept UUID **or** `SB-…` number on account/admin order routes.
- **500s fixed:** GET /admin/orders/cancellations + /admin/orders/queue are
  registered before /admin/orders/:id and non-UUID/non-SB ids 404 (never
  reach Prisma). Regression tests included.
- **Rate limiter:** requests with `X-Internal-Token: <INTERNAL_API_TOKEN>`
  bypass the **global** limiter only (see docs/SECURITY.md "Rate limits");
  the limit itself was NOT raised. Frontend wiring (send the header from
  `server-fetch.ts` `getJson`) is the frontend child's job.
- **Checkout success root cause (frontend, not backend):** the success page
  calls `GET /orders/<order-number>` — no such route exists — and the
  `place()` flow discards the guest `trackingToken` instead of storing it.
  Backend verified: POST /checkout/orders returns `trackingToken` for
  guests and GET /orders/guest/track verifies it (integration test).
  Precise frontend fix is in the Bug H report.
- **Seed fixtures** for the 54 unresolvable-id routes (idempotent upserts in
  `prisma/seed.ts`): seed buyer + 2 fixture orders (PLACED with invoice,
  shipment, pick/pack, courier event, delivery exception, COD collection +
  settlement, return, warranty entitlement + claim, service job + pickup +
  replacement, refund, credit note; CANCELLED with cancellation request),
  bundle, guide post, help FAQ, policy version, scheduled listing,
  attribute group, integration configs, provider event, job execution,
  stock adjustment/count/transfer (+2nd warehouse), part + stock, repair
  job, ticket, expense, reconciliation, export job, marketing
  notification, supplier payment/return. Models that do not exist
  (grading rules, barcodes, activity/alerts, tasks, admin search, product
  import jobs, …) were NOT invented — frontend repoints those pages.
- **Env restore (2026-11-28 ~11:24):** a VM restart mid-pass wiped
  apt-installed PostgreSQL 16 + Redis + the running servers (nothing
  listening, DBs gone). Restored with the new
  `scripts/restore-dev-env.sh` (apt install → cluster start → role/DBs →
  migrate → seed → build) and re-ran the suite + live smoke from scratch.
  Route inventory is now generated by `scripts/gen-route-inventory.py`.

## Open items / known gaps
- `support` and `content` module namespaces have no dedicated router files;
  their endpoints live in `crm` (tickets) and `cms` (content) respectively.
- Email/SMS adapters are local only (log + Notification rows); a mailer consumer
  for `auth.email_verification` / `auth.password_reset` outbox events is still needed.
- SSLCommerz + courier are sandbox/manual adapters, NOT live-verified (see SECURITY.md).
- No domain registered; no production deploy in this run.
- Dev-DB test artefacts (not in the test DB): user `fixcheck@secondboot.test`
  and archived category `test-cat-fix` (catalog fix pass, 2026-11-28); harmless,
  left in place. (Both were lost in the 07:29 VM restart's fresh DB; the fresh
  dev DB was re-seeded from scratch — see TESTING.md "Environment restore".)
- ~~Seed sets no attribute values on listings (`specs: []` in product detail).~~
  **FIXED 2026-11-28:** seed now upserts real MODEL-level attribute values —
  laptop (cpu i5-1135G7, ram 16, storage 512, display 14in, Iris Xe),
  phone (Exynos 1380, ram 8, storage 128, battery 5000mAh, camera 50MP) —
  plus a new seeded monitor model/variant/unit/listing (LG UltraGear 27GP850:
  27in, QHD, 165Hz, Nano IPS). Live smoke: product detail `specs` non-empty
  for all three; integration test "product detail shows seeded specs".
- Pricing module is implemented (15 routes, atomic coupon redemption via
  `redeemCouponAtomic`); shared contracts live at
  `backend/src/shared/contracts/` (auth, catalog, checkout Zod schemas,
  verified against the module schemas) with a synced mirror at repo-root
  `shared/contracts/` for the frontend — the mirror was stale/divergent and
  was re-synced from the backend copy 2026-11-28 07:20 UTC; keep the two in
  sync manually, there is no automated drift check.
- ~~Pricing gaps (from the finance agent's report, verified on disk 2026-11-28):
  **PriceHistory is never written** (0 rows in dev DB) — nothing in catalog
  logs a row on price change, so `GET /admin/prices` returns empty; needs a
  hook in the catalog listing-price update. **Checkout does not call
  `redeemCouponAtomic` yet** — the export exists, wiring is pending in
  checkout. No expiry sweeper: a lapsed ACTIVE promotion/coupon stays ACTIVE
  (redeem enforces the window, so cosmetic only). Dev-DB smoke residue:
  SMOKE25 promotion (ARCHIVED) + coupon (INACTIVE).~~
  **ALL THREE FIXED 2026-11-28:**
  - *PriceHistory:* the catalog update path already wrote a row, but only the
    new price — it now also records `previousPriceMinor`, `changedById`
    (actor), `reason`, `effectiveAt` (new migration columns). Integration
    test: PATCH price → `GET /admin/prices?listingId=` returns the row with
    old/new prices, reason, effectiveAt.
  - *Checkout coupon wiring:* `createOrderAtomic` now calls
    `redeemCouponAtomic` inside the same transaction as order creation
    (replacing the manual create + `updateMany`). `redeemCouponAtomic`
    gained a per-customer cap check (`Coupon.perCustomerLimit`, NULL = no
    cap; guests unkeyed) and an optional `discountMinor` for the redemption
    row. WELCOME10 seeded with `perCustomerLimit: 1`. Integration test:
    first WELCOME10 order 201 (usedCount +1, 1 redemption), second order by
    the same customer 409 "per-customer", no double-count, still 1 order.
  - *Expiry sweeper:* `expirePromotionsAndCoupons()` in `src/jobs/index.ts`
    flips lapsed ACTIVE/SCHEDULED promotions → EXPIRED and lapsed ACTIVE
    coupons → EXPIRED (conditional updateMany, idempotent, JobExecution
    recorded); wired into the worker as BullMQ job `expire-promotions`
    (hourly scheduler) and the in-process periodic run. Integration test:
    lapsed rows expire, live coupon stays ACTIVE, second run returns 0/0.
    (The old dev-DB SMOKE25 residue was lost in the 07:29 restart's fresh DB.)
- ~~Public catalog gaps (frontend reported 404s, fixed 2026-11-28):~~
  **FIXED:** `GET /catalog/search/suggestions` (published model/variant/
  brand names, pg_trgm + ILIKE fallback, `limit`, q required), `GET
  /catalog/collections` (DERIVED — no Collection model: PUBLISHED bundles +
  currently-valid ACTIVE promotions + top-level ACTIVE categories with ≥1
  published listing; empty list when nothing qualifies, never fabricated),
  `GET /catalog/deals` (currently-valid ACTIVE promotions + eligible
  published listings with discounted price), `GET /catalog/brands/:slug`
  (brand + its published listings; 404 only if the brand is missing).
  Contract documented in docs/API_CONTRACTS.md (incl. the PromotionRule
  convention: CATEGORY ruleValue = category slug, VARIANT = variant SKU,
  no rules = all published listings). Live smoke 07:50 +06 on port 4000 +
  4 integration tests.
- ~~Content: no public pages list (only `/content/pages/:slug`).~~
  **FIXED 2026-11-28:** `GET /content/pages` returns PUBLISHED pages as
  `{slug, title, updatedAt}` only. Live smoke: 6 pages; integration test
  asserts the exact key set (no body).

## Fixes applied during the final verification pass (2026-11-28)
- **SECURITY — MFA-pending staff sessions could write (fixed + verified):**
  `loginUser` set the session cookie before throwing 403 `MFA_REQUIRED`, and
  `requireAuth`/`requirePermission` never checked `mfaVerified`. Now both
  enforce it; MFA flow + logout use `requireAuthAllowMfaPending`. Verified
  via curl: pending session → 403 on admin write; after enroll/confirm/
  challenge → 201.
- **Router registry is static imports** (`src/routes.ts`): the dynamic
  `require()` registry could not resolve extensionless `.ts` files under
  Vitest and silently skipped every router (all API routes 404 in tests).
- **TOTP `epochTolerance: 30`** in `src/lib/mfa.ts` (otplib v13 has no
  `window` option): accepts ±1 step so boundary races don't 401 real users.
- **Auth rate limit relaxed in test only** (20 → 1000 / 15 min under
  `NODE_ENV=test`); production limit unchanged.
- **`dotenv` added as a dependency**; seed loads `.env` itself now.
- **`pnpm build` / `pnpm db:migrate` export `PRISMA_SCHEMA_ENGINE_BINARY`
  conditionally** when `~/.cache/prisma-engines/schema-engine` exists —
  `prisma generate` failed with `ECONNRESET` without it on this VM.

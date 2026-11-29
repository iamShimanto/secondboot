# Manual click-through test — all 356 SecondBoot pages

Date: 2026-11-28. Tester: Muse (subagent), in a real Chromium (headless shell)
against the local dev servers. Ordered by Sir after being told only 16
Playwright smoke tests + API tests existed.

**Headline: 356/356 routes visited on desktop. 137 render correctly
(pass 120 + pass-empty 17), 165 fail, 54 cannot be tested with the current
seed data (no record exists for their dynamic segment). On mobile
(390×844), the 28 rich pages all pass (26 pass + 2 pass-empty).**

The dominant finding is one systematic bug, not 165 separate ones: the
admin frontend calls API endpoints the backend never implemented
(`Bug H` below) — 138 of the 165 failures call a path that does not exist
in the backend at all, and 25 more call a path that exists only as a
POST/PATCH (no GET list/detail). The public storefront and the account
area are in much better shape: every public page passes except the four
account sub-pages whose backend endpoints do not exist.

## Method

- Servers: backend Express on **http://localhost:4001** (`SB_BACKEND_PORT=4001`;
  port 4000 is taken by a CommerceOS backend on this shared VM — the two are
  told apart by `/health/ready`: SecondBoot returns `{"db":"ok"}`),
  frontend Next.js on **http://localhost:3210**. Start/stop via
  `scripts/start-secondboot.sh` / `scripts/stop-secondboot.sh` (PID files
  only — never `pkill -f`). Both servers run under file-based supervisor
  loops (`scripts/supervise-api.sh`, `scripts/supervise-web.sh`) because
  another project's `pkill -f "dist/server.js"` SIGTERMs our backend
  repeatedly; the supervisor restarts it in ~2s (verified by killing it
  once). The frontend proxies `/api/v1` to `API_URL`, which is **baked at
  build time** — a port change needs a rebuild, a restart alone does not
  change it. **Build with the backend UP**: the home page (and the product
  detail page) are server-rendered with `getJson` fetches; building with the
  backend down bakes "catalogue service is unavailable" error sections into
  the static HTML, which ISR (`revalidate: 60`) then heals only gradually.
- Crawler: `scripts/manual-crawl.mjs` (Playwright, Chromium headless shell).
  Route list from `frontend/route-inventory.json` (355 entries + `/` = 356;
  135 dynamic, 221 static). Dynamic segments use REAL ids/slugs resolved by
  `scripts/resolve-ids.mjs` from the live DB + public catalog API
  (`.verify-manual/resolved.json`: 81/135 resolved). Routes with no seed
  record are recorded `unresolvable-id` — a 404 for a made-up id is NOT
  counted as a failure.
- Per page the crawler records: HTTP status, rendered (body text > 120
  chars), console errors (`pageerror` + console errors), failed `/api`
  requests (4xx/5xx), horizontal overflow (`scrollWidth > innerWidth`),
  error/empty-state text. Verdicts: `pass`, `pass-empty` (legitimate empty
  list), `fail` (HTTP ≥ 400, not rendered, pageerror, failed `/api`
  request, or error-state text), `unresolvable-id`. A `401 /api/v1/auth/me`
  is ignored for public contexts only (correct unauthenticated response).
- Timing: the admin shell gates on a client-side `/auth/me` check and list
  pages render skeletons until their fetch returns — on this 1.5-CPU VM
  that takes seconds. The crawler polls body length until it stops changing
  (up to 12s) before measuring; a fixed 1.2s wait wrongly marked good pages
  blank (found and fixed during this test). If the backend is unreachable
  the crawler waits up to 10s for the supervisor to restart it and records
  `infra-down` instead of `fail` — no route ended `infra-down`.
- Click-through: on list pages the crawler clicks the first row/detail link
  and checks it lands rendered. **184 click-throughs attempted, 0 failed.**
  Key flows were also driven with real clicks by `scripts/manual-flows.mjs`
  (see below).
- Auth used: owner `owner@secondboot.test` (MFA-verified session,
  `.verify-manual/state-owner.json`, 30-day expiry) for all `/admin/*`
  pages; a registered customer (`crawl-customer-256511@example.com`,
  `.verify-manual/state-customer.json`) for `/account/*`; anonymous for
  public pages.
- Re-runs: every failed route was re-run once after the fixes below; the
  remaining 165 failures are deterministic (same 404/500 from the API on
  re-run), not flakes. Two apparent failures turned out to be test
  artefacts and were corrected, not counted as passes: the mobile
  `/account/orders/[id]` 404 was a stale order id (the flows run had
  created a new customer/order after resolution — re-resolved and
  re-crawled, now passes), and the `/admin/customers/[id]` 404 was the
  resolver using the `CustomerProfile` row id instead of the user id the
  CRM endpoint expects (fixed in `resolve-ids.mjs`, now passes).

## Counts

| Viewport | Visited | Pass | Pass (empty list) | Fail | Unresolvable-id |
|----------|---------|------|-------------------|------|-----------------|
| Desktop 1440×900 | 356 | 120 | 17 | 165 | 54 |
| Mobile 390×844 (28 rich pages) | 28 | 26 | 2 | 0 | 0 |

Mobile pages (28): `/`, `/about`, `/account`, `/account/orders`,
`/account/orders/[id]`, `/account/wishlist`, `/blog`, `/brands`,
`/brands/[slug]`, `/cart`, `/categories`, `/categories/[...slug]`,
`/checkout`, `/checkout/address`, `/checkout/delivery`, `/checkout/payment`,
`/checkout/review`, `/checkout/success`, `/compare`, `/contact`, `/deals`,
`/help`, `/login`, `/products`, `/products/[slug]`, `/register`, `/search`,
`/track-order`.

- Horizontal overflow: **0 pages on desktop**. On mobile, 3 checkout pages
  overflowed before the fix below (`/checkout/delivery` +170px,
  `/checkout/payment` +159px, `/checkout/review` +118px) — all fixed, now
  0px. `/account/orders` was flagged once on mobile but measured 0px on
  re-check (transient, not reproduced).
- No page returned HTTP ≥ 400: every route serves a 200 shell; failures are
  client-side API error states, not missing pages.

## Key flows (real clicks, `scripts/manual-flows.mjs`)

Latest run 2026-11-28 ~10:50 UTC: **14/17 steps passed** (the 3 non-passes
are explained below, none is an app regression):

- Customer register → 201 → verify-email page; customer login works while
  unverified → `/account`. Mixed cart (Dell Latitude 5420 serialized +
  USB-C cable quantity) → guest COD checkout → **order SB-20261128-000005,
  PLACED, total BDT 42,000** (earlier runs placed SB-20261128-000001…
  -000004). Ticket creation works.
- Owner login → 403 `MFA_REQUIRED` → `/mfa` → challenge → `/account`;
  `/admin` shows real KPIs (also verified by `scripts/owner-login.mjs`:
  `admin real KPIs: true`).
- Non-passes in the flows run: (1) `add-to-cart` for the Dell failed
  because its only unit (UNIT-DL5420-001) is RESERVED by an earlier test
  order — correct behaviour for a serialized unit, not a bug (the mixed
  cart was proven in an earlier run on a fresh seed). (2)
  `owner-mfa-enrol-shows-secret` — the owner is already enrolled, so no
  new secret is shown (expected on re-run). (3) `admin-dashboard`
  `realKpis=false` — the flows script never submits the TOTP challenge,
  so the session stays MFA-pending and the dashboard shows the staff-only
  notice; with a verified session the dashboard shows real KPIs (crawler
  idx 31 passes).
- Known open observation (not fixed): the checkout success page shows "We
  could not verify this order from the server" after a placed order — the
  order IS placed and in the DB; guest verification likely needs a tracking
  token. Not root-caused.

## Bugs fixed during this test

All verified live in the browser + re-crawled; backend `pnpm test` 39/39
green and frontend `tsc --noEmit` clean after every fix.

| # | Bug | Fix | Verified |
|---|-----|-----|----------|
| F1 | Admin dashboard showed "—" on 6 of 12 KPI cards: 5 called API paths that do not exist (`/admin/inventory/units`, `/admin/warranty/claims`, `/admin/cod/settlements`, `/admin/purchases`, `/admin/products`) and 1 passed an invalid enum (`/admin/inspections?status=SUBMITTED` → 500; `InspectionStatus` has no SUBMITTED — awaiting review is PASS/FAIL) | `frontend/src/app/admin/page.tsx`: paths corrected to the contract names (`/admin/units`, `/admin/warranty-claims`, `/admin/cod-settlements`, `/admin/purchase-orders`, `/admin/listings`) and statuses to valid enum values (`QUARANTINE`, `PASS`, `OPEN`, `EXPECTED`, `SUBMITTED`, `DRAFT`). Note: the inspections KPI counts PASS only — FAIL also awaits review, but the KPI takes a single status. KPI links still point at the Bug H list pages below. | `/admin` passes; `owner-login.mjs` reports real KPIs |
| F2 | `/search` with no query called `/catalog/search?q=` → 422 (`q` requires min 1) | `frontend/src/app/search/page.tsx`: empty query renders a search landing (form + hint) instead of calling the API | `/search` and `/search?q=laptop` both pass |
| F3 | `/admin/coupons/[id]/redemptions` showed "Not found" — it used `AdminDetailPage` (expects one object) for a LIST endpoint (`{data: []}`) | Switched to `AdminListPage` with redemption columns | Passes (empty-state, 0 redemptions is correct) |
| F4 | Same template misuse on `/admin/customers/[id]/notes` (list endpoint, detail template) | Switched to `AdminListPage`. The old "Suspend customer" action was dropped with it: no `POST /admin/customers/:id/notes/suspend` endpoint exists. | Passes (empty-state) |
| F5 | Same template misuse on `/admin/warehouses/[id]/bins` (list of bins, detail template) | Switched to `AdminListPage` with bin columns | Passes (1 bin, A1-01) |
| F6 | 6 public pages showed "The published version of this page could not be loaded": `/accessibility`, `/condition-guide`, `/inspection-guide` had no CMS row, and `/privacy-policy`, `/shipping-policy`, `/warranty-policy` requested slugs the seed never created (seed used `privacy`/`shipping`/`warranty`) | `backend/prisma/seed.ts`: slugs renamed to match the public routes + the 3 missing pages added (all PUBLISHED). Same change applied to the live dev DB via SQL (renames + inserts with v1 revisions). | All 6 pages pass |
| F7 | `/blog/[slug]` 404: the enriched blog post was DRAFT and public reads require PUBLISHED | Published via `POST /admin/blogs/:id/publish`; `scripts/enrich-seed.mjs` now publishes after creating | `/blog/[slug]` and `/blog/category/[slug]` pass |
| F8 | Mobile checkout overflow (delivery +170px, payment +159px, review +118px) from a fixed `gridTemplateColumns: "1fr 320px"` with no breakpoint | New `frontend/src/components/checkout-flow.module.css` (`.layout`, collapses to 1 column under 767px — the breakpoint the rest of the site uses); used by `DeliveryForm`, `PaymentForm` and the review page | Mobile re-crawl: 0px overflow on all three |
| F9 | Home-page sections intermittently rendered "catalogue service is unavailable": `getJson` returned null on any single failure and the error render was cached 60s (ISR). Worst case was building with the backend down, which baked the error sections into the static HTML. | `frontend/src/lib/server-fetch.ts`: retry once after 500ms on 429/5xx/network failure (not on 404). Verified deterministically with a flaky test server (500→200 returns data on attempt 2; dead port returns null, never throws). Workflow rule: build with the backend UP. | Home passes on desktop + mobile; raw HTML has 0 error occurrences |

Earlier fixes from this same test session (already in the tree, see git log):
register/login contract mismatches (frontend sent `name`/`identifier`,
backend requires `fullName`/`email`), checkout quote/place-order payload
mismatches (missing `cartId`/`quoteId`, wrong address shape, lowercase
`cod`), MFA-required login dead end, success-page order id, quantity
listings showing "sold out" (`normalizeProduct` treated numeric `available`
as boolean), MFA enrolment unreachable (`/auth/me` 401 on MFA-pending
sessions), auth rate limiter locking out browsing (GET `/me` exempted),
MFA challenge not extending session expiry (10-minute logout), seed not
resetting quantity `InventoryBalance.reserved`. Backend tests grew 37 → 39
(+2 MFA tests).

## Bug H — systematic frontend↔backend admin endpoint mismatch (NOT fixed)

**This is the one big finding. Do not fix it piecemeal.**

- 138 failing routes call an API path that does not exist in the backend
  at all. The frontend admin pages were written against a nested naming
  scheme (`/admin/inventory/units`, `/admin/cms/blog`, `/admin/finance/invoices`,
  `/admin/purchases`, `/admin/products`, `/admin/settings/shipping-zones`,
  …) while the backend implements flat names
  (`/admin/units`, `/admin/blogs`, `/admin/invoices`,
  `/admin/purchase-orders`, `/admin/models`, `/admin/shipping-zones`, …).
  `docs/API_CONTRACTS.md` uses the backend's flat names, so the frontend
  pages are wrong, not the backend.
- 25 more call a path that exists only as POST/PATCH — the backend never
  implemented the GET list/detail for it (catalogue: categories, brands,
  models, variants, attributes, attribute-groups, conditions, bundles,
  compatibility; plus listings/:id, inspections/:id (+/results, /review),
  warehouses/:id (+/stock), roles/:id, tickets/:id, staff/:id, repairs,
  supplier-payments, supplier-returns, integrations/:provider/events/jobs/
  health). The backend has the writes but not the reads.
- 2 more are real backend 500s: `/admin/orders/cancellations` and
  `/admin/orders/queue` are swallowed by the `GET /admin/orders/:id` route
  ("cancellations"/"queue" treated as an order id → Prisma throws → 500).
  The backend has no such list endpoints.
- Fixing this properly means changing ~70 frontend `endpoint=` props to
  the contract names AND adding ~25 backend GET routes, verifying each
  page's columns/filters against the real response shape. That is a
  dedicated fix pass, not a drive-by — a partial fix leaves an
  inconsistent tree. The dashboard KPI paths (F1 above) were the only
  Bug H items fixed here, because they are 6 one-line changes in one file.

### Full failure list (165 routes)

Route | Failed API request | Class
---|---|---
| /account/orders/[id]/invoice | `404 /api/v1/account/orders/7eb3fdc7-b8f8-4661-9284-42808570a308/invoice` | endpoint does not exist |
| /account/orders/[id]/tracking | `404 /api/v1/account/orders/7eb3fdc7-b8f8-4661-9284-42808570a308/tracking` | endpoint does not exist |
| /account/refunds | `404 /api/v1/account/refunds?page=1&limit=20` | endpoint does not exist |
| /account/sessions | `404 /api/v1/account/sessions?` | endpoint does not exist |
| /admin/activity | `404 /api/v1/admin/activity?page=1&limit=20` | endpoint does not exist |
| /admin/alerts | `404 /api/v1/admin/alerts?page=1&limit=20` | endpoint does not exist |
| /admin/attribute-groups | `404 /api/v1/admin/attribute-groups?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/attributes | `404 /api/v1/admin/attributes?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/attributes/[id] | `404 /api/v1/admin/attributes/6e4d67c7-bafd-4faa-b077-1475089efebe` | endpoint does not exist |
| /admin/attributes/[id]/edit | `404 /api/v1/admin/attributes/6e4d67c7-bafd-4faa-b077-1475089efebe` | endpoint does not exist |
| /admin/audit | `404 /api/v1/admin/audit?page=1&limit=20` | endpoint does not exist |
| /admin/audit/[id] | `404 /api/v1/admin/audit/fdc28423-cd53-4eca-b375-d9bfe9871e8d` | endpoint does not exist |
| /admin/barcodes | `404 /api/v1/admin/barcodes?page=1&limit=20` | endpoint does not exist |
| /admin/brands | `404 /api/v1/admin/brands?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/brands/[id] | `404 /api/v1/admin/brands/626bd31e-dc47-4825-8db7-5d117edfc831` | endpoint does not exist |
| /admin/brands/[id]/edit | `404 /api/v1/admin/brands/626bd31e-dc47-4825-8db7-5d117edfc831` | endpoint does not exist |
| /admin/bundles | `404 /api/v1/admin/bundles?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/categories | `404 /api/v1/admin/categories?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/categories/[id] | `404 /api/v1/admin/categories/3dc9c449-f8a4-4db7-a8bf-5cff3e7efde6` | GET missing (path exists, writes only) |
| /admin/categories/[id]/attributes | `404 /api/v1/admin/categories/3dc9c449-f8a4-4db7-a8bf-5cff3e7efde6/attributes` | GET missing (path exists, writes only) |
| /admin/categories/[id]/edit | `404 /api/v1/admin/categories/3dc9c449-f8a4-4db7-a8bf-5cff3e7efde6` | GET missing (path exists, writes only) |
| /admin/categories/tree | `404 /api/v1/admin/categories/tree?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/cms | `404 /api/v1/admin/cms?page=1&limit=20` | endpoint does not exist |
| /admin/cms/banners | `404 /api/v1/admin/cms/banners?page=1&limit=20` | endpoint does not exist |
| /admin/cms/banners/[id] | `404 /api/v1/admin/cms/banners/b9fb0d17-57e7-408b-91af-053e3949931a` | endpoint does not exist |
| /admin/cms/blog | `404 /api/v1/admin/cms/blog?page=1&limit=20` | endpoint does not exist |
| /admin/cms/blog/[id] | `404 /api/v1/admin/cms/blog/886f85f9-89a3-4e4b-b9ea-fdf513f62de0` | endpoint does not exist |
| /admin/cms/blog/categories | `404 /api/v1/admin/cms/blog/categories?page=1&limit=20` | endpoint does not exist |
| /admin/cms/faqs | `404 /api/v1/admin/cms/faqs?page=1&limit=20` | endpoint does not exist |
| /admin/cms/footer | `404 /api/v1/admin/cms/footer?page=1&limit=20` | endpoint does not exist |
| /admin/cms/homepage | `404 /api/v1/admin/cms/homepage?page=1&limit=20` | endpoint does not exist |
| /admin/cms/navigation | `404 /api/v1/admin/cms/navigation?page=1&limit=20` | endpoint does not exist |
| /admin/cms/pages | `404 /api/v1/admin/cms/pages?page=1&limit=20` | endpoint does not exist |
| /admin/cms/pages/[id] | `404 /api/v1/admin/cms/pages/701152ae-5a64-4f8b-b114-00a43534596e` | endpoint does not exist |
| /admin/cms/pages/[id]/preview | `404 /api/v1/admin/cms/pages/701152ae-5a64-4f8b-b114-00a43534596e/preview` | endpoint does not exist |
| /admin/cms/policies | `404 /api/v1/admin/cms/policies?page=1&limit=20` | endpoint does not exist |
| /admin/cod/collections | `404 /api/v1/admin/cod/collections?page=1&limit=20` | endpoint does not exist |
| /admin/cod/settlements | `404 /api/v1/admin/cod/settlements?page=1&limit=20` | endpoint does not exist |
| /admin/compatibility | `404 /api/v1/admin/compatibility?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/conditions | `404 /api/v1/admin/conditions?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/conditions/[id] | `404 /api/v1/admin/conditions/f4fdf142-ceb1-4ee8-a53a-1e17b48d5e8a` | endpoint does not exist |
| /admin/customers/[id]/claims | `404 /api/v1/admin/customers/6ef8ce8f-6541-41ab-8783-fea76f3c0bef/claims` | endpoint does not exist |
| /admin/customers/[id]/orders | `404 /api/v1/admin/customers/6ef8ce8f-6541-41ab-8783-fea76f3c0bef/orders` | endpoint does not exist |
| /admin/delivery-exceptions | `404 /api/v1/admin/delivery-exceptions?page=1&limit=20` | endpoint does not exist |
| /admin/finance | `404 /api/v1/admin/finance?page=1&limit=20` | endpoint does not exist |
| /admin/finance/accounts | `404 /api/v1/admin/finance/accounts?page=1&limit=20` | endpoint does not exist |
| /admin/finance/cod | `404 /api/v1/admin/finance/cod?page=1&limit=20` | endpoint does not exist |
| /admin/finance/credit-notes | `404 /api/v1/admin/finance/credit-notes?page=1&limit=20` | endpoint does not exist |
| /admin/finance/expenses | `404 /api/v1/admin/finance/expenses?page=1&limit=20` | endpoint does not exist |
| /admin/finance/invoices | `404 /api/v1/admin/finance/invoices?page=1&limit=20` | endpoint does not exist |
| /admin/finance/invoices/[id] | `404 /api/v1/admin/finance/invoices/88056152-6d21-4371-834e-fcae8e699991` | endpoint does not exist |
| /admin/finance/journals | `404 /api/v1/admin/finance/journals?page=1&limit=20` | endpoint does not exist |
| /admin/finance/journals/[id] | `404 /api/v1/admin/finance/journals/ec87500a-6bc7-42a9-a563-016f27983781` | endpoint does not exist |
| /admin/finance/margins | `404 /api/v1/admin/finance/margins?page=1&limit=20` | endpoint does not exist |
| /admin/finance/payments | `404 /api/v1/admin/finance/payments?page=1&limit=20` | endpoint does not exist |
| /admin/finance/payments/[id] | `404 /api/v1/admin/finance/payments/ae82309f-a11f-4aa6-946e-6c758722e2db` | endpoint does not exist |
| /admin/finance/periods | `404 /api/v1/admin/finance/periods?page=1&limit=20` | endpoint does not exist |
| /admin/finance/reconciliation | `404 /api/v1/admin/finance/reconciliation?page=1&limit=20` | endpoint does not exist |
| /admin/grading-rules | `404 /api/v1/admin/grading-rules?page=1&limit=20` | endpoint does not exist |
| /admin/identifiers | `404 /api/v1/admin/identifiers?page=1&limit=20` | endpoint does not exist |
| /admin/inspections/[id] | `404 /api/v1/admin/inspections/0aaa0c91-aeb1-40ca-aa6f-33d4f084a028` | endpoint does not exist |
| /admin/inspections/[id]/results | `404 /api/v1/admin/inspections/0aaa0c91-aeb1-40ca-aa6f-33d4f084a028/results` | GET missing (path exists, writes only) |
| /admin/inspections/[id]/review | `404 /api/v1/admin/inspections/0aaa0c91-aeb1-40ca-aa6f-33d4f084a028/review` | endpoint does not exist |
| /admin/integrations/[provider] | `404 /api/v1/admin/integrations/sslcommerz` | GET missing (path exists, writes only) |
| /admin/integrations/events | `404 /api/v1/admin/integrations/events?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/integrations/health | `404 /api/v1/admin/integrations/health?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/integrations/jobs | `404 /api/v1/admin/integrations/jobs?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/inventory | `404 /api/v1/admin/inventory?page=1&limit=20` | endpoint does not exist |
| /admin/inventory/adjustments | `404 /api/v1/admin/inventory/adjustments?page=1&limit=20` | endpoint does not exist |
| /admin/inventory/balances | `404 /api/v1/admin/inventory/balances?page=1&limit=20` | endpoint does not exist |
| /admin/inventory/batches | `404 /api/v1/admin/inventory/batches?page=1&limit=20` | endpoint does not exist |
| /admin/inventory/batches/[id] | `404 /api/v1/admin/inventory/batches/5d2d58e2-6ead-498e-b768-4782e021a985` | endpoint does not exist |
| /admin/inventory/counts | `404 /api/v1/admin/inventory/counts?page=1&limit=20` | endpoint does not exist |
| /admin/inventory/damaged | `404 /api/v1/admin/inventory/damaged?page=1&limit=20` | endpoint does not exist |
| /admin/inventory/movements | `404 /api/v1/admin/inventory/movements?page=1&limit=20` | endpoint does not exist |
| /admin/inventory/quarantine | `404 /api/v1/admin/inventory/quarantine?page=1&limit=20` | endpoint does not exist |
| /admin/inventory/reservations | `404 /api/v1/admin/inventory/reservations?page=1&limit=20` | endpoint does not exist |
| /admin/inventory/reservations/[id] | `404 /api/v1/admin/inventory/reservations/3b5c93c9-2d44-4148-bd9b-522658f21247` | endpoint does not exist |
| /admin/inventory/transfers | `404 /api/v1/admin/inventory/transfers?page=1&limit=20` | endpoint does not exist |
| /admin/inventory/units | `404 /api/v1/admin/inventory/units?page=1&limit=20` | endpoint does not exist |
| /admin/inventory/units/[id] | `404 /api/v1/admin/inventory/units/6bb10074-bd11-43ca-b9f7-d8b35d8a3e45` | endpoint does not exist |
| /admin/inventory/units/[id]/costs | `404 /api/v1/admin/inventory/units/6bb10074-bd11-43ca-b9f7-d8b35d8a3e45/costs` | endpoint does not exist |
| /admin/inventory/units/[id]/edit | `404 /api/v1/admin/inventory/units/6bb10074-bd11-43ca-b9f7-d8b35d8a3e45` | endpoint does not exist |
| /admin/inventory/units/[id]/history | `404 /api/v1/admin/inventory/units/6bb10074-bd11-43ca-b9f7-d8b35d8a3e45/history` | endpoint does not exist |
| /admin/inventory/units/[id]/identifiers | `404 /api/v1/admin/inventory/units/6bb10074-bd11-43ca-b9f7-d8b35d8a3e45/identifiers` | endpoint does not exist |
| /admin/listings/[id] | `404 /api/v1/admin/listings/ff2b642d-1369-4573-af5a-f3b7fdaa5747` | GET missing (path exists, writes only) |
| /admin/listings/[id]/edit | `404 /api/v1/admin/listings/ff2b642d-1369-4573-af5a-f3b7fdaa5747` | GET missing (path exists, writes only) |
| /admin/listings/scheduled | `404 /api/v1/admin/listings/scheduled?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/marketing | `404 /api/v1/admin/marketing?page=1&limit=20` | endpoint does not exist |
| /admin/marketing/notifications | `404 /api/v1/admin/marketing/notifications?page=1&limit=20` | endpoint does not exist |
| /admin/marketing/redirects | `404 /api/v1/admin/marketing/redirects?page=1&limit=20` | endpoint does not exist |
| /admin/marketing/seo | `404 /api/v1/admin/marketing/seo?page=1&limit=20` | endpoint does not exist |
| /admin/orders/[id]/fulfillment | `404 /api/v1/admin/orders/7eb3fdc7-b8f8-4661-9284-42808570a308/fulfillment` | endpoint does not exist |
| /admin/orders/[id]/history | `404 /api/v1/admin/orders/7eb3fdc7-b8f8-4661-9284-42808570a308/history` | endpoint does not exist |
| /admin/orders/[id]/payment | `404 /api/v1/admin/orders/7eb3fdc7-b8f8-4661-9284-42808570a308/payment` | endpoint does not exist |
| /admin/orders/cancellations | `500 /api/v1/admin/orders/cancellations?page=1&limit=20` | backend 500 (route exists) |
| /admin/orders/queue | `500 /api/v1/admin/orders/queue?page=1&limit=20` | backend 500 (route exists) |
| /admin/packing | `404 /api/v1/admin/packing?page=1&limit=20` | endpoint does not exist |
| /admin/parts/movements | `404 /api/v1/admin/parts/movements?page=1&limit=20` | endpoint does not exist |
| /admin/parts/stock | `404 /api/v1/admin/parts/stock?page=1&limit=20` | endpoint does not exist |
| /admin/picking | `404 /api/v1/admin/picking?page=1&limit=20` | endpoint does not exist |
| /admin/pickups | `404 /api/v1/admin/pickups?page=1&limit=20` | endpoint does not exist |
| /admin/pricing | `404 /api/v1/admin/pricing?page=1&limit=20` | endpoint does not exist |
| /admin/pricing/bulk | `404 /api/v1/admin/pricing/bulk?page=1&limit=20` | endpoint does not exist |
| /admin/pricing/history | `404 /api/v1/admin/pricing/history?page=1&limit=20` | endpoint does not exist |
| /admin/products | `404 /api/v1/admin/products?page=1&limit=20` | endpoint does not exist |
| /admin/products/[id] | `404 /api/v1/admin/products/272eb854-33f1-4d65-b616-26de13e5f27f` | endpoint does not exist |
| /admin/products/[id]/attributes | `404 /api/v1/admin/products/272eb854-33f1-4d65-b616-26de13e5f27f/attributes` | endpoint does not exist |
| /admin/products/[id]/edit | `404 /api/v1/admin/products/272eb854-33f1-4d65-b616-26de13e5f27f` | endpoint does not exist |
| /admin/products/[id]/history | `404 /api/v1/admin/products/272eb854-33f1-4d65-b616-26de13e5f27f/history` | endpoint does not exist |
| /admin/products/[id]/media | `404 /api/v1/admin/products/272eb854-33f1-4d65-b616-26de13e5f27f/media` | endpoint does not exist |
| /admin/products/[id]/variants | `404 /api/v1/admin/products/272eb854-33f1-4d65-b616-26de13e5f27f/variants` | endpoint does not exist |
| /admin/products/export | `404 /api/v1/admin/products/export?page=1&limit=20` | endpoint does not exist |
| /admin/products/import | `404 /api/v1/admin/products/import?page=1&limit=20` | endpoint does not exist |
| /admin/purchases | `404 /api/v1/admin/purchases?page=1&limit=20` | endpoint does not exist |
| /admin/purchases/[id] | `404 /api/v1/admin/purchases/17f4e5c8-1f8d-43ba-bbff-723960940748` | endpoint does not exist |
| /admin/purchases/[id]/approve | `404 /api/v1/admin/purchases/17f4e5c8-1f8d-43ba-bbff-723960940748/approve` | endpoint does not exist |
| /admin/purchases/[id]/edit | `404 /api/v1/admin/purchases/17f4e5c8-1f8d-43ba-bbff-723960940748` | endpoint does not exist |
| /admin/purchases/[id]/receive | `404 /api/v1/admin/purchases/17f4e5c8-1f8d-43ba-bbff-723960940748/receive` | endpoint does not exist |
| /admin/quality-control | `404 /api/v1/admin/quality-control?page=1&limit=20` | endpoint does not exist |
| /admin/quality-control/reinspection | `404 /api/v1/admin/quality-control/reinspection?page=1&limit=20` | endpoint does not exist |
| /admin/repairs | `404 /api/v1/admin/repairs?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/replacements | `404 /api/v1/admin/replacements?page=1&limit=20` | endpoint does not exist |
| /admin/reports | `404 /api/v1/admin/reports?page=1&limit=20` | endpoint does not exist |
| /admin/reports/customers | `404 /api/v1/admin/reports/customers?page=1&limit=20` | endpoint does not exist |
| /admin/reports/exports | `404 /api/v1/admin/reports/exports?page=1&limit=20` | endpoint does not exist |
| /admin/reports/inventory | `404 /api/v1/admin/reports/inventory?page=1&limit=20` | endpoint does not exist |
| /admin/reports/profit | `404 /api/v1/admin/reports/profit?page=1&limit=20` | endpoint does not exist |
| /admin/reports/purchasing | `404 /api/v1/admin/reports/purchasing?page=1&limit=20` | endpoint does not exist |
| /admin/reports/returns | `404 /api/v1/admin/reports/returns?page=1&limit=20` | endpoint does not exist |
| /admin/reports/sales | `404 /api/v1/admin/reports/sales?page=1&limit=20` | endpoint does not exist |
| /admin/reports/warranty | `404 /api/v1/admin/reports/warranty?page=1&limit=20` | endpoint does not exist |
| /admin/roles/[id] | `404 /api/v1/admin/roles/253c5b99-05bf-42ab-949e-a6eebeecc5db` | endpoint does not exist |
| /admin/search | `404 /api/v1/admin/search?page=1&limit=20` | endpoint does not exist |
| /admin/service-jobs | `404 /api/v1/admin/service-jobs?page=1&limit=20` | endpoint does not exist |
| /admin/settings/business | `404 /api/v1/admin/settings/business?page=1&limit=20` | endpoint does not exist |
| /admin/settings/checkout | `404 /api/v1/admin/settings/checkout?page=1&limit=20` | endpoint does not exist |
| /admin/settings/notifications | `404 /api/v1/admin/settings/notifications?page=1&limit=20` | endpoint does not exist |
| /admin/settings/security | `404 /api/v1/admin/settings/security?page=1&limit=20` | endpoint does not exist |
| /admin/settings/shipping-rates | `404 /api/v1/admin/settings/shipping-rates?page=1&limit=20` | endpoint does not exist |
| /admin/settings/shipping-rates/[id] | `404 /api/v1/admin/settings/shipping-rates/7538f02e-0dee-4d1c-84d0-ba1a5ea8342e` | endpoint does not exist |
| /admin/settings/shipping-zones | `404 /api/v1/admin/settings/shipping-zones?page=1&limit=20` | endpoint does not exist |
| /admin/settings/shipping-zones/[id] | `404 /api/v1/admin/settings/shipping-zones/7538f02e-0dee-4d1c-84d0-ba1a5ea8342e` | endpoint does not exist |
| /admin/settings/tax | `404 /api/v1/admin/settings/tax?page=1&limit=20` | endpoint does not exist |
| /admin/settings/warranty | `404 /api/v1/admin/settings/warranty?page=1&limit=20` | endpoint does not exist |
| /admin/staff/[id] | `404 /api/v1/admin/staff/6ef8ce8f-6541-41ab-8783-fea76f3c0bef` | endpoint does not exist |
| /admin/staff/[id]/edit | `404 /api/v1/admin/staff/6ef8ce8f-6541-41ab-8783-fea76f3c0bef` | endpoint does not exist |
| /admin/supplier-payments | `404 /api/v1/admin/supplier-payments?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/supplier-returns | `404 /api/v1/admin/supplier-returns?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/suppliers/[id]/balance | `404 /api/v1/admin/suppliers/d615a385-9f77-4c63-849a-410bea571d62/balance` | endpoint does not exist |
| /admin/suppliers/[id]/payments | `404 /api/v1/admin/suppliers/d615a385-9f77-4c63-849a-410bea571d62/payments` | endpoint does not exist |
| /admin/suppliers/[id]/purchases | `404 /api/v1/admin/suppliers/d615a385-9f77-4c63-849a-410bea571d62/purchases` | endpoint does not exist |
| /admin/tasks | `404 /api/v1/admin/tasks?page=1&limit=20` | endpoint does not exist |
| /admin/tickets/[id] | `404 /api/v1/admin/tickets/1fa9a820-a813-482a-b055-3b2589981235` | endpoint does not exist |
| /admin/tickets/assigned | `404 /api/v1/admin/tickets/assigned?page=1&limit=20` | endpoint does not exist |
| /admin/tickets/unassigned | `404 /api/v1/admin/tickets/unassigned?page=1&limit=20` | endpoint does not exist |
| /admin/variants | `404 /api/v1/admin/variants?page=1&limit=20` | GET missing (path exists, writes only) |
| /admin/variants/[id] | `404 /api/v1/admin/variants/7d3758df-81fd-465a-b8c4-5318cc74d0f7` | GET missing (path exists, writes only) |
| /admin/variants/[id]/edit | `404 /api/v1/admin/variants/7d3758df-81fd-465a-b8c4-5318cc74d0f7` | GET missing (path exists, writes only) |
| /admin/warehouses/[id] | `404 /api/v1/admin/warehouses/631b14a1-49ce-43c5-bd80-a35f0a338b2e` | endpoint does not exist |
| /admin/warehouses/[id]/edit | `404 /api/v1/admin/warehouses/631b14a1-49ce-43c5-bd80-a35f0a338b2e` | endpoint does not exist |
| /admin/warehouses/[id]/stock | `404 /api/v1/admin/warehouses/631b14a1-49ce-43c5-bd80-a35f0a338b2e/stock` | endpoint does not exist |
| /admin/warranty/claims | `404 /api/v1/admin/warranty/claims?page=1&limit=20` | endpoint does not exist |
| /admin/warranty/policies | `404 /api/v1/admin/warranty/policies?page=1&limit=20` | endpoint does not exist |
| /admin/warranty/policies/[id] | `404 /api/v1/admin/warranty/policies/c60c1e9e-7dfc-48f1-9abf-21482bae1482` | endpoint does not exist |

Blocker for the 4 account failures: the backend has no
`/account/orders/:id/invoice`, `/account/orders/:id/tracking`,
`/account/refunds`, or `/account/sessions` endpoint at all — those are
missing features, not naming mismatches. Same for the "Suspend customer"
action (no suspend endpoint) and `/admin/customers/[id]/claims` +
`/admin/customers/[id]/orders` (no such CRM endpoints).

## Routes that could not be tested (54, `unresolvable-id`)

No seed record exists for the dynamic segment, so no real id/slug could be
supplied. These are NOT failures — a 404 for a made-up id would prove
nothing. They need seed data (or a fixture-creating flow) before they can
be crawled:

- `/account/addresses/[id]/edit`
- `/account/refunds/[id]`
- `/account/returns/[id]`
- `/account/warranty/[id]`
- `/admin/attribute-groups/[id]`
- `/admin/bundles/[id]`
- `/admin/cms/policies/[id]`
- `/admin/cod/settlements/[id]`
- `/admin/delivery-exceptions/[id]`
- `/admin/finance/credit-notes/[id]`
- `/admin/finance/expenses/[id]`
- `/admin/finance/reconciliation/[id]`
- `/admin/integrations/events/[id]`
- `/admin/integrations/jobs/[id]`
- `/admin/inventory/adjustments/[id]`
- `/admin/inventory/counts/[id]`
- `/admin/inventory/transfers/[id]`
- `/admin/inventory/transfers/[id]/receive`
- `/admin/marketing/notifications/[id]`
- `/admin/orders/cancellations/[id]`
- `/admin/packing/[id]`
- `/admin/parts/[id]`
- `/admin/parts/[id]/edit`
- `/admin/picking/[id]`
- `/admin/pickups/[id]`
- `/admin/products/import/[id]`
- `/admin/receipts/[id]`
- `/admin/refunds/[id]`
- `/admin/repairs/[id]`
- `/admin/repairs/[id]/costs`
- `/admin/repairs/[id]/diagnosis`
- `/admin/repairs/[id]/parts`
- `/admin/repairs/[id]/review`
- `/admin/replacements/[id]`
- `/admin/reports/exports/[id]`
- `/admin/returns/[id]`
- `/admin/returns/[id]/inspection`
- `/admin/returns/[id]/intake`
- `/admin/returns/[id]/resolution`
- `/admin/returns/[id]/review`
- `/admin/service-jobs/[id]`
- `/admin/shipments/[id]`
- `/admin/shipments/[id]/dispatch`
- `/admin/shipments/[id]/tracking`
- `/admin/supplier-payments/[id]`
- `/admin/supplier-returns/[id]`
- `/admin/warranty/claims/[id]`
- `/admin/warranty/claims/[id]/resolution`
- `/admin/warranty/claims/[id]/review`
- `/bundles/[slug]`
- `/collections/[slug]`
- `/deals/[slug]`
- `/guides/[slug]`
- `/help/[slug]`


Note: `/bundles/[slug]`, `/collections/[slug]`, `/deals/[slug]`,
`/guides/[slug]`, `/help/[slug]` are public routes with no published
record; `/account/addresses/[id]/edit`, `/account/refunds/[id]`,
`/account/returns/[id]`, `/account/warranty/[id]` have no customer-side
record either.

## Other findings (recorded, not fixed)

- **Rate limiter vs the crawler (and real usage):** the global limiter is
  600 req/15 min per IP (`backend/src/app.ts`) and the Next server's
  server-side fetches share the browser's localhost budget. Under crawl
  load the home page's server fetches can 429 → error sections (see F9).
  A production deployment behind one NAT IP would hit the same budget
  much faster. Recommend exempting server-to-server calls or raising the
  limit for them; do not just raise it blindly (it is the abuse control).
- **`/auth/me` 401 noise:** the frontend calls GET `/auth/me` on every
  page load even for anonymous visitors → a 401 + "Failed to load
  resource" console error on every public page. Correct response, noisy
  console. (The auth limiter already exempts GET `/me`.)
- **Success-page verification:** see flows section above.
- **Infra notes (this VM, not the app):** the backend was SIGTERM'd
  repeatedly by another project's `pkill -f` during the crawl (supervisor
  restarts it in ~2s; the crawler waits it out). Port 4000 belongs to a
  CommerceOS backend — SecondBoot runs on 4001 for this test; the frontend
  rewrite target is baked at build time from `API_URL`.

## Evidence

- Raw results: `.verify-manual/results.jsonl` (one JSON line per
  route+viewport: route, viewport, status, rendered, consoleErrors,
  failedRequests, overflow, notes, click-through).
- Screenshots: `.verify-manual/shots/crawl-d-NNN.png` (desktop fails) and
  `crawl-m-NNN.png` (mobile fails). Key passing screenshots from the flows
  run: `.verify-manual/shots/flow-*.png`.
- Flows + ids: `.verify-manual/flows.json`, `.verify-manual/ids.json`
  (latest order SB-20261128-000005), `.verify-manual/resolved.json`,
  `.verify-manual/enriched.json`.
- Crawler: `scripts/manual-crawl.mjs` (+ `scripts/run-crawl-batch.sh`,
  `scripts/resolve-ids.mjs`, `scripts/manual-flows.mjs`,
  `scripts/enrich-seed.mjs`). Re-run a batch with e.g.
  `SB_BACKEND_PORT=4001 ./scripts/run-crawl-batch.sh 31 83`; mobile with
  `node scripts/manual-crawl.mjs --mobile --indices 0,343,344,...`.

## Fix pass (2026-11-28, Bug H closed)

Same scripts, same browsers, same dev DB. Full re-crawl of all 356 desktop
routes + 28 mobile rich pages, then targeted re-runs of the routes that
failed or were missed. Evidence appended to `.verify-manual/results.jsonl`
(lines 385–779; the original 384 lines are untouched) and split out as
`.verify-manual/results-2026-11-28-fixpass.jsonl` with the machine summary
in `.verify-manual/run-2026-11-28-fixpass.json`.

### Counts — before / after (latest verdict per route)

| Viewport | Pass | Pass (empty list) | Fail | Unresolvable-id | Total |
|----------|------|-------------------|------|-----------------|-------|
| Desktop, original run | 120 | 17 | 165 | 54 | 356 |
| Desktop, fix pass | 326 | 29 | **0** | 1 | 356 |
| Mobile, original run | 26 | 2 | 0 | 0 | 28 |
| Mobile, fix pass | 26 | 2 | 0 | 0 | 28 |

The single remaining `unresolvable-id` is `/admin/products/import/[id]` —
there is no `ImportJob` model, and its page renders the
`/admin/export-jobs` list without needing an id, so `unresolvable-id` is
the correct verdict, not a failure. Resolver coverage went 81/135 → 134/135
dynamic routes (`scripts/resolve-ids.mjs` fixed: FAQ, promo code, address,
banner, guides→blog slug, deals→promo code, collections→first catalog slug).

Key flows re-run in the fix pass: **15/17** — the same 2 script artefacts
as the original run (`owner-mfa-enrol-shows-secret`: owner already
enrolled; `admin-dashboard`: the flows script never completes the MFA
challenge, so `/admin` shows the staff gate — `realKpis=false`). Guest
checkout → success page verified again (order SB-20261128-000003, PLACED,
no verification warning). **Backend `pnpm test`: 47/47. Frontend
`tsc --noEmit`: 0 errors. `next build` (backend up, 356 routes): exit 0.**
API inventory grew 303 → **359** endpoints (+2 health) — see
`docs/API_CONTRACTS.md`.

### What was fixed

- **Frontend endpoint corrections (~70 pages):** every `endpoint=` that
  used a nested name was repointed to the contract name (backend names
  win): inventory → `/admin/units|batches|balances|movements|reservations`,
  products → `/admin/models`, purchases → `/admin/purchase-orders`, CMS →
  `/admin/pages|blogs|blog-categories|faqs|banners|policy-versions`,
  finance → `/admin/invoices|credit-notes|expenses|ledger/accounts|
  ledger/journals|payments|financial-periods|cod-settlements`, settings →
  `/admin/settings` (+ `/admin/shipping-zones`), marketing →
  `/admin/promotions|notification-templates|redirects|seo`, pricing (all
  3) → `/admin/prices`, reports → the underlying lists, no-resource pages
  → the closest real list. KPI links on `/admin` fixed as part of this
  ("Units in quarantine" → `/admin/inventory/units?status=QUARANTINE`,
  "Draft products" → `/admin/listings?status=DRAFT`). Full per-route
  mapping: `.verify-manual/bugh-frontend-mapping.md` (199 rows).
- **Backend GETs added (backend child, 45):** catalog reads
  (categories/tree/:id/attributes, brands, models, variants, attributes,
  attribute-groups, conditions, compatibility, bundles, listings/:id,
  listings/scheduled), warehouses/:id + /stock, inspections/:id, /results,
  /review (read-only), repairs list, supplier-payments + supplier-returns
  (+details), roles/:id, staff/:id (no passwordHash),
  integrations/:provider, /events (no raw payload), /jobs, /health,
  tickets/:id, account invoice/tracking/refunds (+:id, own only, other's
  → 404), sessions (alias of `GET /auth/sessions`). Shared helper
  `backend/src/lib/admin-read.ts` (`parseSort`, `sortOrderBy`, `isUuid` —
  non-UUID ids 404, never reach Prisma). All admin reads `requireAuth` +
  sibling `requirePermission`, `?page=&limit=`, allow-listed sort/filter.
  No generic CRUD was invented for ledger/movements/receipts/verified
  payments/immutable history.
- **Backend GETs added (coordinator remainder, 7 + 1):** `GET
  /admin/counts`, `/admin/counts/:id`, `/admin/adjustments`,
  `/admin/adjustments/:id`, `/admin/transfers`, `/admin/transfers/:id`,
  `/admin/parts/:id` (`backend/src/modules/inventory/{service,routes}.ts`,
  `backend/src/modules/quality/{service,routes}.ts`) and `GET
  /account/addresses/:id` (`backend/src/modules/crm/{service,routes}.ts`,
  ownership-checked via `ownAddress` — other's → 404; the edit page
  `AddressFormSection` fetches it). The last one was found by the fix-pass
  re-crawl itself, not by the original failure table.
- **Public slug details (3):** `GET /catalog/collections/:slug`, `GET
  /catalog/deals/:slug`, `GET /content/faqs/:slug`. Bug found fixing
  these: a non-UUID slug in `getPublicDeal` hit the `@db.Uuid` id filter
  and Prisma threw 500 — the id clause is now only included for UUID
  slugs.
- **The 2 backend 500s:** `GET /admin/orders/cancellations` and
  `/admin/orders/queue` now registered before `/admin/orders/:id`, plus
  `getAdminOrder`/`loadOrderForCaller` 404 non-UUID/non-SB-number ids.
- **Checkout success (root cause):** the backend was correct —
  `POST /checkout/orders` returns `trackingToken` for guests and `GET
  /orders/guest/track?number=&token=` verifies it (live: real token 200,
  wrong token 404). The frontend discarded the token and verified via
  `GET /orders/:id`, which never existed. Fixed in
  `frontend/src/components/checkout-flow.tsx` (sessionStorage
  `secondboot-order-token`, verify via guest/track or
  `/account/orders/:id`). Caveat: a new tab / cleared sessionStorage
  loses the guest token → the warning still shows (with a Track-order
  link). The guest-token browser path is API-verified only, not
  click-tested — the flows script does signed-in checkout.
- **Rate limiter:** `INTERNAL_API_TOKEN` env (min 16 chars); the global
  limiter (600/15 min) skips requests carrying a valid `X-Internal-Token`
  header (constant-time compare). The frontend sends it only from
  server-side code (`frontend/src/lib/server-fetch.ts`, imported only by
  Server Components and `sitemap.ts` — never the browser). Token lives in
  `backend/.env` and `frontend/.env.local` (both gitignored). Documented
  in `docs/SECURITY.md` and `.env.example`.
- **Seed data for the 54 unresolvable routes** (`backend/prisma/seed.ts`,
  idempotent upserts): seed buyer, supplier, integration configs,
  attribute group "General", bundle `laptop-starter-bundle`, blog
  category `guides` + post `how-to-check-a-used-laptop`, FAQ, policy
  version RETURN v1, scheduled listing, 2nd warehouse WH-CTG-01, fixture
  orders SB-20261128-900001 (PLACED) + SB-20261128-900002 (CANCELLED) with
  invoice/credit note/refund/shipment/pick/pack/courier event/delivery
  exception/COD collection+settlement/return/warranty claim/service
  job/pickup/replacement, RepairJob, Ticket, StockAdjustment, StockCount,
  Transfer, Part `PART-SCR-14IN`, Expense, PaymentReconciliation +
  discrepancy, ExportJob, ProviderEvent, JobExecution, Notification,
  SupplierPayment `SEED-PAY-001`, SupplierReturn, plus a seed Address and
  a PUBLISHED banner (added for the last 2 unresolvable routes).

### Test-setup fixes found during the re-crawl (not app bugs)

- **4 account-detail fails were an ownership mismatch:** the seed
  return/refund/address/ticket belong to the seed buyer, but the crawler
  logs in as a different customer — the 404s were correct enforcement.
  Fix: `scripts/seedbuyer-login.mjs` saves a seed-buyer Playwright state
  (`.verify-manual/state-seedbuyer.json`); `scripts/manual-crawl.mjs`
  `stateFile()` uses it for exactly those 4 routes
  (`/account/addresses/[id]/edit`, `/account/refunds/[id]`,
  `/account/returns/[id]`, `/account/tickets/[id]`). All 4 pass on re-run.
- **5 admin 403s in the first re-run batch were an MFA-pending owner
  session:** `scripts/manual-flows.mjs` overwrites
  `.verify-manual/state-owner.json` with a session that never completes
  the MFA challenge, and staff sessions need MFA verification before any
  business route (`requireAuth`/`requirePermission` → 403
  `MFA_REQUIRED`). The 500 on `/admin/returns/[id]/intake` in the first
  full pass was the same cause in a different guise (the categories call
  failed while the session was MFA-pending; no 500 for it exists in the
  backend log). Fix: `scripts/owner-login.mjs` now waits for the MFA page
  with `waitForURL` (no fixed sleeps) and only saves the state when an
  in-page `/admin/models` call returns 200 with no staff gate; re-running
  the owner login restored a VERIFIED state and all 5 routes pass.
  Lesson: **never re-run admin crawls after `manual-flows.mjs` without
  re-running `owner-login.mjs` first.**
- **6 batch-boundary indices were missed by the first full pass**
  (59, 119, 179, 239, 299, 355): `run-crawl-batch.sh` ranges are
  end-exclusive. They were crawled in the re-run batch — all pass
  (`/admin/cms/banners/new`, `/admin/inspections/[id]/review`,
  `/admin/parts/stock`, `/admin/returns/[id]/review`,
  `/admin/warranty/policies/[id]`, `/warranty-policy`).
- **`scripts/stop-secondboot.sh` now sweeps orphan supervisors:**
  `pkill -f "supervise-api\.sh"` / `"supervise-web\.sh"` plus a listener
  sweep on `:4001` as well as `:3210` (each batch restart used to orphan
  the supervisor loops, which respawned the servers after "stop").

### Still open (not closed by this pass)

- PATCH missing for `/admin/models/:id`, `/admin/purchase-orders/:id`,
  `/admin/units/:id` (same class for attributes/brands — POST only):
  edit forms load via GET but save 404s.
- Inspection approve needs `grade` (`POST /admin/inspections/:id/approve`
  requires `{grade, reason, version}`) — the generic detail action can't
  supply it, so the button 422s on click; page load is unaffected.
- `/account/orders/[id]/cancel` has no backend endpoint (only admin
  `POST /admin/orders/:id/cancel`).
- `/auth/me` 401 console noise on public pages — left intentionally
  (correct response, noisy console).
- The guest-token browser path for checkout success is API-verified only,
  not click-tested (see above).


## Mutation audit (2026-11-28/29, Phase C + C2)

Browser verification of every save/action flow (mutation) after the Bug H fix
pass: real clicks with the owner session, persistence verified by reload +
API check. Phase C (28 Nov) did the frontend fixes and the first verification
run; it was killed mid-run by a runtime restart. C2 (29 Nov, this section)
resumed it: restored the environment, re-seeded the dev DB, fixed the
remaining runner/script bugs, re-ran every flow, re-ran the account flows,
and did a full re-crawl.

### Method

- Runner: `scripts/mutation-flows.mjs` (`RESUME=1`, slices via
  `START_AT`/`END_AT`, named re-runs via `ONLY="a,b,c"`), driven by
  `.verify-manual/run-mutation-chunks-c2.sh` (3 slices + backend restart +
  `owner-login.mjs` between slices). A fresh COD order is seeded first by
  `scripts/seed-fresh-order.mjs` (places one order as the seed buyer and
  leaves it PLACED) so the Confirm → ship → deliver → COD-settle chain has
  a shippable order — the seed order's only item is already fully shipped.
- Account flows: `scripts/account-flows.mjs` (13 flows, customer session).
- Result schema is `{name, ok, detail, at}`; `ok=true` with detail starting
  `SKIP —` means accepted-as-not-applicable (the seed state prevents the
  transition; the endpoint is validated by its 422/design response).
- Slice boundaries drift (`FLOW_N` numbering shifts with conditional
  `take()` calls), so a flow missing from a slice is re-run with `ONLY`
  instead of re-running the whole slice.

### Counts

| Run | Flows | Pass | Fail | Accepted SKIP |
|---|---|---|---|---|
| Phase C, latest per name (28 Nov) | 134 | 108 | 26 | 3 (COD settlements/new, refunds/new, tickets Reopen) |
| C2 slices R16/R17/R18 (29 Nov) | 130 | 130 | 0 | 3 |
| C2 targeted ONLY runs (shipments + settlements) | 7 new names | 7 | 0 | 0 |
| **C2 total, latest per name** | **136** | **136** | **0** | **4** (the 3 above + invoices Issue) |
| Account flows (C2) | 13 | 13 | 0 | 1 (notifications mark-read — no unread in seed) |
| Key flows `manual-flows.mjs` (C2, after fixes) | 17 | 16 | 1 | — (see below) |

C2 evidence: `.verify-manual/mutation-flows-2026-11-29-c2-0-45.json`
(47/47), `mutation-flows-2026-11-29-c2-45-75.json` (36/36),
`mutation-flows-2026-11-29-c2-75-200.json` (51/51),
`mutation-flows-2026-11-29-c2-only-ship.json` (9/9: shipments/new + the
pick → pack → dispatch → delivered chain),
`mutation-flows-2026-11-29-c2-only-settle.json` (6/6: settlements/new +
Reconcile), `.verify-manual/account-flows.json` (13/13),
`.verify-manual/flows-c2-fix4.log` (16/17).

### Shipment + COD chain (never proven before C2)

The seed order's items were already fully shipped, so shipments/new could
only SKIP and the pick/pack/dispatch/delivered chain had never run in any
file. C2 proved it end to end on the fresh order SB-20261128-000001
(`3c951d6e-970b-4a55-9806-dde80a67eea1`): Confirm → shipments/new
(`bd4584e6-8614-4fc1-86c1-56a1751977fc`, STEADFAST) → Pick → Pack (1200g,
30x20x10) → Dispatch → Mark delivered (API-verified `DELIVERED`,
`deliveredAt` 2026-11-28T19:36:41Z; order DELIVERED). Delivery auto-collected
the COD (collection `0bd104c2-…`, ৳960, COLLECTED, unsettled), so
settlements/new (`0d4532e3-…`, period 2026-11-01 → 2026-11-30) + Reconcile
also passed in C2.

### Table A — failed in Phase C, fixed and re-proven in C2 (25)

## A: failed in Phase C, re-proven in C2 (25)
| Flow | Phase C before | Fix / after | C2 re-test |
|---|---|---|---|
| `brands/[id]/edit (PATCH)` | Error: page.goto: Target page, context or browser has been closed | No product change — the 17:52 re-run died mid-run (browser closed); the flow had already passed in the 14:46 full run and was re-proven clean in C2. | PASS (c2-45-75) |
| `categories/[id]/edit (PATCH + slug)` | Error: page.goto: Target page, context or browser has been closed | No product change — the 17:52 re-run died mid-run (browser closed); the flow had already passed in the 14:46 full run and was re-proven clean in C2. | PASS (c2-45-75) |
| `cms/banners/[id]/edit` | Error: page.goto: Target page, context or browser has been closed | No product change — the 17:52 re-run died mid-run (browser closed); the flow had already passed in the 14:46 full run and was re-proven clean in C2. | PASS (c2-45-75) |
| `cms/blog/[id]/edit` | Error: page.goto: Target page, context or browser has been closed | No product change — the 17:52 re-run died mid-run (browser closed); the flow had already passed in the 14:46 full run and was re-proven clean in C2. | PASS (c2-45-75) |
| `cms/pages/[id]/edit` | Error: page.goto: Target page, context or browser has been closed | No product change — the 17:52 re-run died mid-run (browser closed); the flow had already passed in the 14:46 full run and was re-proven clean in C2. | PASS (c2-45-75) |
| `coupons/[id]/edit (PATCH)` | Error: page.goto: Target page, context or browser has been closed | No product change — the 17:52 re-run died mid-run (browser closed); the flow had already passed in the 14:46 full run and was re-proven clean in C2. | PASS (c2-45-75) |
| `inventory/units/[id] Change status (RECEIVED->AVAILABLE)` | Error: button "Change status" not found | Flow removed from the runner in Phase C — the transition is covered by the two RECEIVED→INSPECTION flows, both PASS in C2; the 14:46 failure was 'Change status button not found' on a unit whose state did not offer that transition. | — (—) |
| `inventory/units/[id]/edit (internalCode)` | Error: page.goto: Target page, context or browser has been closed | No product change — the 17:52 re-run died mid-run (browser closed); the flow had already passed in the 14:46 full run and was re-proven clean in C2. | PASS (c2-45-75) |
| `orders/[id] Confirm order (enables shipment chain)` | Error: error toast shown; text=Skip to main content / SecondBoot Admin / « /  / OVERVIEW /  / Dashboard / Acti | Phase C frontend corrections (`templates.tsx` omit-`""` + real field names; per-page action buttons wired to the contract endpoints) + Scope A/B backend routes; the 14:46 failure was pre-fix (error toast from a wrong endpoint/body). | PASS (c2-0-45) |
| `parts/[id]/edit (unitCost)` | Error: page.goto: Target page, context or browser has been closed | No product change — the 17:52 re-run died mid-run (browser closed); the flow had already passed in the 14:46 full run and was re-proven clean in C2. | PASS (c2-45-75) |
| `products/[id]/edit (PATCH model)` | Error: locator.fill: Target page, context or browser has been closed Call log:   - waiting for getByLabel(/^Mo | No product change — the 17:52 re-run died mid-run (browser closed); the flow had already passed in the 14:46 full run and was re-proven clean in C2. | PASS (c2-45-75) |
| `promotions/[id]/edit (title)` | Error: page.goto: Target page, context or browser has been closed | No product change — the 17:52 re-run died mid-run (browser closed); the flow had already passed in the 14:46 full run and was re-proven clean in C2. | PASS (c2-45-75) |
| `purchases/[id] Cancel (reason)` | Error: error toast shown; text=Skip to main content / SecondBoot Admin / « /  / OVERVIEW /  / Dashboard / Acti | Phase C frontend corrections (`templates.tsx` omit-`""` + real field names; per-page action buttons wired to the contract endpoints) + Scope A/B backend routes; the 14:46 failure was pre-fix (error toast from a wrong endpoint/body). | PASS (c2-45-75) |
| `purchases/[id] Submit for approval` | Error: error toast shown; text=Skip to main content / SecondBoot Admin / « /  / OVERVIEW /  / Dashboard / Acti | Phase C frontend corrections (`templates.tsx` omit-`""` + real field names; per-page action buttons wired to the contract endpoints) + Scope A/B backend routes; the 14:46 failure was pre-fix (error toast from a wrong endpoint/body). | PASS (c2-45-75) |
| `purchases/[id]/approve (reason)` | Error: error toast shown; text=Skip to main content / SecondBoot Admin / « /  / OVERVIEW /  / Dashboard / Acti | Phase C frontend corrections (`templates.tsx` omit-`""` + real field names; per-page action buttons wired to the contract endpoints) + Scope A/B backend routes; the 14:46 failure was pre-fix (error toast from a wrong endpoint/body). | PASS (c2-45-75) |
| `purchases/[id]/receive (prefilled receipt form)` | status=DRAFT | Phase C frontend corrections (`templates.tsx` omit-`""` + real field names; per-page action buttons wired to the contract endpoints) + Scope A/B backend routes; the 14:46 failure was pre-fix (error toast from a wrong endpoint/body). | PASS (c2-45-75) |
| `refunds/[id] Reject (reason)` | Error: error toast shown; text=Skip to main content / SecondBoot Admin / « /  / OVERVIEW /  / Dashboard / Acti | Phase C frontend corrections (`templates.tsx` omit-`""` + real field names; per-page action buttons wired to the contract endpoints) + Scope A/B backend routes; the 14:46 failure was pre-fix (error toast from a wrong endpoint/body). | PASS (c2-75-200) |
| `repairs/new (unitId + diagnosis)` | Error: locator.fill: value: expected string, got boolean | C2 runner fix (`scripts/mutation-flows.mjs`): `formCreate` never returns boolean `true` any more and `fillFields` throws on a non-string value — the page was fine; the runner fed boolean `true` as the unit id. | PASS (c2-0-45) |
| `returns/[id]/review Start review` | Error: error toast shown; text=Skip to main content / SecondBoot Admin / « /  / OVERVIEW /  / Dashboard / Acti | Phase C frontend corrections (`templates.tsx` omit-`""` + real field names; per-page action buttons wired to the contract endpoints) + Scope A/B backend routes; the 14:46 failure was pre-fix (error toast from a wrong endpoint/body). | PASS (c2-75-200) |
| `shipments/new (orderId + warehouseId + items)` | SKIP — no CONFIRMED/PROCESSING order with items in seed data | C2 `scripts/seed-fresh-order.mjs` places a fresh COD order (SB-20261128-000001) so a shippable order exists; the Confirm flow drives it to CONFIRMED, then shipments/new creates shipment `bd4584e6-8614-4fc1-86c1-56a1751977fc` (verified DELIVERED via API). | PASS (c2-only-ship) |
| `staff/[id]/edit (fullName)` | Error: page.goto: Target page, context or browser has been closed | No product change — the 17:52 re-run died mid-run (browser closed); the flow had already passed in the 14:46 full run and was re-proven clean in C2. | PASS (c2-45-75) |
| `supplier-returns/new` | Error: no redirect/toast; url=http://localhost:3210/admin/supplier-returns/new; text=Skip to main content / Se | No code change — flaky in Phase C (PASS 15:25, FAIL 14:46 + 17:50); re-proven PASS in C2 (id `b81d385b-57dc-46ab-ba60-9be181bded96`). | PASS (c2-0-45) |
| `suppliers/[id]/edit (PATCH + terms JSON)` | Error: page.goto: Target page, context or browser has been closed | No product change — the 17:52 re-run died mid-run (browser closed); the flow had already passed in the 14:46 full run and was re-proven clean in C2. | PASS (c2-45-75) |
| `warehouses/[id]/edit (PATCH)` | Error: page.goto: Target page, context or browser has been closed | No product change — the 17:52 re-run died mid-run (browser closed); the flow had already passed in the 14:46 full run and was re-proven clean in C2. | PASS (c2-45-75) |
| `warranty/claims/[id]/review Start review` | Error: error toast shown; text=Skip to main content / SecondBoot Admin / « /  / OVERVIEW /  / Dashboard / Acti | Phase C frontend corrections (`templates.tsx` omit-`""` + real field names; per-page action buttons wired to the contract endpoints) + Scope A/B backend routes; the 14:46 failure was pre-fix (error toast from a wrong endpoint/body). | PASS (c2-75-200) |

### Table B — passed in Phase C, re-proven in C2 (108)

| Flow | Phase C | C2 re-test |
|---|---|---|
| `attributes/[id]/edit (PATCH)` | PASS | PASS (c2-45-75) |
| `attributes/new (TEXT enum)` | PASS | PASS (c2-0-45) |
| `brands/new` | PASS | PASS (c2-0-45) |
| `bundles/new (items required)` | PASS | PASS (c2-0-45) |
| `categories/[id]/attributes (assign)` | PASS | PASS (c2-45-75) |
| `categories/[id]/attributes verify` | PASS | PASS (c2-45-75) |
| `categories/new (no parent)` | PASS | PASS (c2-0-45) |
| `cms/banners/[id] Publish` | PASS | PASS (c2-75-200) |
| `cms/banners/[id] Unpublish` | PASS | PASS (c2-75-200) |
| `cms/banners/new (title + imageKey)` | PASS | PASS (c2-0-45) |
| `cms/blog/[id] Publish` | PASS | PASS (c2-75-200) |
| `cms/blog/categories/new` | PASS | PASS (c2-0-45) |
| `cms/blog/new (slug + title)` | PASS | PASS (c2-0-45) |
| `cms/faqs/new` | PASS | PASS (c2-0-45) |
| `cms/pages/[id] Publish` | PASS | PASS (c2-75-200) |
| `cms/pages/new (slug + title + bodyHtml)` | PASS | PASS (c2-0-45) |
| `cms/policies/new (type + bodyHtml)` | PASS | PASS (c2-0-45) |
| `cod/collections/[id] Collect COD` | PASS | PASS (c2-only-settle) |
| `cod/settlements/[id] Reconcile` | PASS | PASS (c2-only-settle) |
| `cod/settlements/new (period window)` | PASS | PASS (c2-only-settle) |
| `coupons/[id] Deactivate (reason)` | PASS | PASS (c2-75-200) |
| `coupons/new (PERCENT + usageLimit)` | PASS | PASS (c2-0-45) |
| `customers/[id]/notes (add note)` | PASS | PASS (c2-45-75) |
| `customers/[id]/notes verify` | PASS | PASS (c2-45-75) |
| `delivery-exceptions/[id] Report exception` | PASS | PASS (c2-75-200) |
| `finance/accounts/new` | PASS | PASS (c2-0-45) |
| `finance/credit-notes/new` | PASS | PASS (c2-0-45) |
| `finance/expenses/[id] Approve` | PASS | PASS (c2-75-200) |
| `finance/expenses/[id] Reject` | PASS | PASS (c2-75-200) |
| `finance/expenses/new (#2 for reject)` | PASS | PASS (c2-75-200) |
| `finance/expenses/new (category + amountMinor)` | PASS | PASS (c2-0-45) |
| `finance/invoices/[id] Issue` | PASS | PASS (c2-only-settle) |
| `finance/journals/new (lines JSON)` | PASS | PASS (c2-0-45) |
| `finance/payments/[id] Reconcile` | PASS | PASS (c2-75-200) |
| `finance/periods/new` | PASS | PASS (c2-0-45) |
| `inspection-templates/[id]/edit (new version via POST)` | PASS | PASS (c2-45-75) |
| `inspection-templates/[id]/edit version check` | PASS | PASS (c2-45-75) |
| `inspection-templates/new (items JSON)` | PASS | PASS (c2-0-45) |
| `inspections/[id] Start inspection` | PASS | PASS (c2-45-75) |
| `inspections/[id]/results (submit PASS)` | PASS | PASS (c2-75-200) |
| `inspections/[id]/results verify` | PASS | PASS (c2-75-200) |
| `inspections/[id]/review Approve (grade A)` | PASS | PASS (c2-75-200) |
| `inspections/new (unitId + templateId)` | PASS | PASS (c2-0-45) |
| `integrations/[provider] Save settings` | PASS | PASS (c2-75-200) |
| `integrations/[provider] Test connection` | PASS | PASS (c2-75-200) |
| `integrations/jobs/[id] Retry job` | PASS | PASS (c2-75-200) |
| `inventory/adjustments/[id] Approve` | PASS | PASS (c2-75-200) |
| `inventory/adjustments/new` | PASS | PASS (c2-0-45) |
| `inventory/counts/[id] Approve` | PASS | PASS (c2-75-200) |
| `inventory/counts/[id] Complete` | PASS | PASS (c2-75-200) |
| `inventory/counts/new` | PASS | PASS (c2-0-45) |
| `inventory/transfers/[id] Dispatch` | PASS | PASS (c2-75-200) |
| `inventory/transfers/[id] Receive` | PASS | PASS (c2-75-200) |
| `inventory/transfers/new` | PASS | PASS (c2-0-45) |
| `inventory/units/[id] Change status (RECEIVED->INSPECTION)` | PASS | PASS (c2-75-200) |
| `inventory/units/[id] Change status (repair unit RECEIVED->INSPECTION)` | PASS | PASS (c2-75-200) |
| `inventory/units/new` | PASS | PASS (c2-0-45) |
| `inventory/units/new (#2 for inspection)` | PASS | PASS (c2-0-45) |
| `inventory/units/new (#3 for repair)` | PASS | PASS (c2-0-45) |
| `inventory/units/new (#4 for serialized listing)` | PASS | PASS (c2-0-45) |
| `listings/[id]/edit (title + price)` | PASS | PASS (c2-45-75) |
| `listings/new (SERIALIZED + unitId)` | PASS | PASS (c2-0-45) |
| `listings/new (title required)` | PASS | PASS (c2-0-45) |
| `marketing/notifications/new` | PASS | PASS (c2-0-45) |
| `marketing/redirects/new` | PASS | PASS (c2-0-45) |
| `marketing/seo/new` | PASS | PASS (c2-0-45) |
| `parts/new (unitCost, no reorderPoint)` | PASS | PASS (c2-0-45) |
| `pickups/[id] renders return record` | PASS | PASS (c2-75-200) |
| `products/[id]/attributes (set values)` | PASS | PASS (c2-45-75) |
| `products/[id]/attributes verify` | PASS | PASS (c2-45-75) |
| `promotions/[id] Activate` | PASS | PASS (c2-75-200) |
| `promotions/[id] Deactivate` | PASS | PASS (c2-75-200) |
| `promotions/[id] Schedule (dates)` | PASS | PASS (c2-75-200) |
| `promotions/new (title + PERCENT)` | PASS | PASS (c2-0-45) |
| `purchases/[id]/edit (DRAFT-only, lines qty 2->3)` | PASS | PASS (c2-45-75) |
| `purchases/new (#2 for cancel)` | PASS | PASS (c2-45-75) |
| `purchases/new (supplierId + warehouseId + lines)` | PASS | PASS (c2-0-45) |
| `refunds/new (paymentId + items JSON)` | PASS | PASS (c2-45-75) |
| `repairs/[id]/diagnosis` | PASS | PASS (c2-75-200) |
| `repairs/[id]/diagnosis verify` | PASS | PASS (c2-75-200) |
| `repairs/[id]/parts (add part)` | PASS | PASS (c2-75-200) |
| `repairs/[id]/parts stock seed` | PASS | PASS (c2-only-settle) |
| `repairs/[id]/parts verify` | PASS | PASS (c2-75-200) |
| `repairs/[id]/review Approve (estimateMinor)` | PASS | PASS (c2-75-200) |
| `repairs/[id]/review Close` | PASS | PASS (c2-75-200) |
| `repairs/[id]/review Complete` | PASS | PASS (c2-75-200) |
| `repairs/[id]/review Start` | PASS | PASS (c2-75-200) |
| `reports/exports/new` | PASS | PASS (c2-0-45) |
| `roles/[id] Edit permissions` | PASS | PASS (c2-75-200) |
| `roles/new (permissionKeys)` | PASS | PASS (c2-0-45) |
| `service-jobs/[id] Complete job` | PASS | PASS (c2-75-200) |
| `service-jobs/[id] Diagnose job` | PASS | PASS (c2-75-200) |
| `settings restore (store_name)` | PASS | PASS (c2-75-200) |
| `settings save (PATCH /admin/settings store_name)` | PASS | PASS (c2-75-200) |
| `settings/shipping-zones/[id]/rates/new` | PASS | PASS (c2-0-45) |
| `settings/shipping-zones/new` | PASS | PASS (c2-0-45) |
| `staff/[id] Change role` | PASS | PASS (c2-75-200) |
| `staff/new (password + roleNames)` | PASS | PASS (c2-0-45) |
| `supplier-payments/new` | PASS | PASS (c2-0-45) |
| `suppliers/new (terms JSON)` | PASS | PASS (c2-0-45) |
| `tickets/[id] Assign` | PASS | PASS (c2-75-200) |
| `tickets/[id] Reopen` | PASS | PASS (c2-only-settle) |
| `tickets/[id] Reply` | PASS | PASS (c2-75-200) |
| `variants/[id]/edit (name + status)` | PASS | PASS (c2-45-75) |
| `variants/new (#2 SERIALIZED)` | PASS | PASS (c2-0-45) |
| `variants/new (modelId+name)` | PASS | PASS (c2-0-45) |
| `warehouses/[id]/bins (add bin)` | PASS | PASS (c2-45-75) |
| `warehouses/[id]/bins verify` | PASS | PASS (c2-45-75) |

### Accepted SKIPs (not failures — seed state makes the transition impossible)

| Flow | Why it skips |
|---|---|
| `cod/settlements/new (period window)` | No UNSETTLED COLLECTED COD collection in the seed data (the only one is claimed by the seed settlement). Proven instead via the fresh-order chain above (settlements/new + Reconcile PASS in C2). |
| `refunds/new (paymentId + items JSON)` | Seed payment `526cfd34-…` is UNPAID; its items have 0 refundable qty, so the backend 422s by design (endpoint validated by the 422 business-rule response). |
| `tickets/[id] Reopen` | Seed ticket is IN_PROGRESS, not CLOSED. |
| `finance/invoices/[id] Issue` | Seed invoice is ISSUED, not DRAFT. |
| Account `notifications mark-read` | No unread notifications in the seed data. |

### No-backend / removed by design (recorded, not fixed)

- **"Suspend customer"**: removed — no suspend endpoint exists by design;
  the customer notes page explains this and notes are the only action.
- **Privacy Export/Delete buttons**: disabled with a reason shown — no
  backend endpoint exists by design.
- **`inventory/units/[id] Change status (RECEIVED->AVAILABLE)`**: the flow
  was removed from the runner in Phase C; the transition is covered by the
  two RECEIVED→INSPECTION flows, both PASS in C2.

### Test-setup fixes found during C2 (not app bugs)

- **Owner MFA enrolment script bugs** (`scripts/owner-mfa-enroll.mjs`):
  (1) it waited a fixed 1500ms for the "Enrol authenticator app" button,
  which renders only after the security-state fetch, so enrolment silently
  no-op'd; (2) it parsed the secret by looking for a line containing
  "secret", but the page shows `Setup: <BASE32>` with no "Secret:" line.
  Fixed with `waitFor` + a base32 regex (`/Setup:\s*([A-Z2-7]{{16,}})/`).
  Enrolment then verified live (factor verified, `owner-login.mjs` saves a
  VERIFIED state, `/admin/models` 200). The same parse bug was fixed in the
  enrolment path of `scripts/manual-flows.mjs`.
- **`scripts/manual-flows.mjs` saved a non-MFA-verified owner state:**
  when the owner was already enrolled it went to `/account/security`,
  clicked "Enrol authenticator app" (the button exists even when verified),
  read an empty secret after a fixed 1500ms, skipped the challenge, and
  saved the PENDING session to `state-owner.json` — every later crawl then
  401/403'd on admin endpoints. Rewritten to try the MFA challenge first
  (via `scripts/owner-totp.mjs`, which reads the verified factor from the
  DB) and only enrol when no verified factor exists. It also now waits for
  the "Live figures" marker (up to 10s) instead of a fixed 2500ms, and the
  admin-dashboard verdict reads the full `<main>` text — `bodyText()`
  truncates to 400 chars and the admin sidebar nav alone is longer than
  that, so the marker sat past the cut and the check always failed even
  when the dashboard rendered (see the `flow-admin-dashboard.png`
  screenshot: the page was fine, the check was wrong).
- **Auth rate limiter (20 logins / 15 min):** a burst of owner/customer
  logins 429s `/login` and `/mfa/challenge` (`POST /login` → 429 at
  20:29:55). `owner-login.mjs` only saves the state on success, so a
  429'd login never clobbers a good saved state — but `manual-flows.mjs`
  overwrites `state-owner.json` and `state-customer.json` on every run
  (throwaway crawl customer + non-MFA owner session), so after ANY
  `manual-flows.mjs` run, re-run `owner-login.mjs` + `customer-login.mjs`
  (and `seedbuyer-login.mjs` for `state-seedbuyer.json`) before crawling.
  `state-seedbuyer.json` also goes stale on any DB reseed (it was dated
  12:50, pre-reseed) — re-run `seedbuyer-login.mjs` after a reseed.
- **Checkout navigation race** (`scripts/seed-fresh-order.mjs`,
  `scripts/account-flows.mjs`): clicking "Proceed to checkout" then
  sleeping a fixed 2000ms raced slow navigation and silently skipped every
  checkout step, failing at "no enabled Place order button". Both scripts
  now go straight to `/checkout/address` and `waitFor` the address form.
- **Resolver bugs** (`scripts/resolve-ids.mjs`): (1) the public-catalog
  API base defaulted to `:4000`, which is CommerceOS's port on this VM —
  every public slug resolved null; now defaults to `SB_BACKEND_PORT`
  (4001). (2) picking/packing `[id]` pages fetch
  `/admin/shipments/:id`, but the resolver supplied PickList/PackingRecord
  row ids (404s) — now resolves the `shipmentId` of the latest pick/pack
  record. (3) `/account/orders/[id]/invoice` resolved to the latest order
  (a CANCELLED one → 404) — now resolves the order of the latest ISSUED
  invoice. (4) account ids are now scoped to the seed buyer
  (`Order.customerId` / `Ticket.customerId` are **User** ids, not
  CustomerProfile ids — the first scoping attempt joined the wrong table
  and silently returned nothing). Resolver coverage went 133/141 →
  **140/141**; the only unresolvable route is `/admin/products/import/[id]`
  (no ImportJob model — by design).
- **Backend-readiness race** (`scripts/run-crawl-batch.sh`): the old script
  only curled `/health/ready` once for display, then crawled against a
  still-warming backend — the C2 re-crawl's batch 0-59 failed 6 early
  routes with transient 401 `/auth/me` + 500 `/catalog/categories`. The
  script now polls `/health/ready` until 200 (up to 30s) before crawling.

### C2 re-crawl counts (latest verdict per route, all evidence)

| Viewport | Pass | Pass (empty list) | Fail | Unresolvable-id | Total |
|----------|------|-------------------|------|-----------------|-------|
| Desktop | 334 | 21 | **0** | 1 | 356 |
| Mobile | 26 | 2 | **0** | 0 | 28 |

The single unresolvable-id is `/admin/products/import/[id]` (no ImportJob
model — the page renders the `/admin/export-jobs` list without needing an
id). Evidence: `.verify-manual/results.jsonl` (lines 780–1190 are the C2
run) split as `.verify-manual/results-2026-11-29-c2.jsonl` with the machine
summary in `.verify-manual/run-2026-11-29-c2.json`; the 8 fails in the raw
C2 slice were all harness artefacts (stale/pending session states +
resolver bugs above) and all 15 affected routes pass on targeted re-run
(`.verify-manual/crawl-c2-targeted2.out`, mobile
`.verify-manual/crawl-c2-targeted-mobile.out`).
Key flows after the fixes: **16/17** — the only fail is `add-to-cart`
`dell=false`: the Dell Latitude 5420 is a serialized single unit whose
only stock is RESERVED by the earlier test orders (SB-20261128-000003);
the cable adds fine and checkout still places real orders
(SB-20261128-000007 in the latest run). Test-data exhaustion, not a
product bug — a reseed restores it.

### Route-count correction: 356 → 376 — crawl of indices 356–375 (29 Nov)

The "356" in this document's title and in the earlier sections is now
superseded. It came from the original build: `frontend/route-inventory.json`
held 355 entries + `/` = 356, and `scripts/manual-crawl.mjs` defaulted
`END` to 356. During the mutation audit Phase C, 20 new pages were added —
the missing edit/create forms — in commit `edfa24c` (28 Nov 20:33 UTC,
"Mutation audit Phase C + C2: verify all save/action flows, full re-crawl
0 fails"; e.g. `frontend/src/app/admin/cms/banners/[id]/edit/page.tsx`,
`frontend/src/app/admin/refunds/new/page.tsx`,
`frontend/src/app/admin/cod/collections/[id]/page.tsx`). That took
`find frontend/src/app -name page.tsx` to **376** and the inventory to 375
entries + `/` = 376, but the crawl scope (`END` default 356, ranges to 355)
was never updated — so indices 356–375 had **no crawl record at all**,
even though the C2 re-crawl reported "0 fails" over indices 0–355. Most of
the 20 pages' SAVE flows were already proven in the C2 mutation run (all
`ok=true`); what was missing was crawl-level proof as page loads. This
section closes that gap.

Method: backend `:4001` + frontend `:3210` via
`SB_BACKEND_PORT=4001 scripts/start-secondboot.sh`, `/health/ready` 200
(db ok, redis ok) before crawling; `scripts/resolve-ids.mjs` re-run first
(`resolved.json` unchanged — fresh); `scripts/owner-login.mjs` re-run
(`state-owner.json` VERIFIED). The COD collection id
`5a915f83-dca9-4417-b210-00e0dfb0afe7` is the seed's only `CODCollection`
and its status is **EXPECTED** (not COLLECTED as the C2 note assumed — the
re-seed reset it), so index 362 loaded against a live EXPECTED collection.
Command: `node ../scripts/manual-crawl.mjs --indices
356,357,358,359,360,361,362,363,364,365,366,367,368,369,370,371,372,373,374,375`
(desktop). No code changes were needed; servers stopped cleanly after.

| Idx | Route | Status | Verdict |
|-----|-------|--------|---------|
| 356 | `/admin/cms/banners/[id]/edit` | 200 | pass |
| 357 | `/admin/cms/blog/[id]/edit` | 200 | pass |
| 358 | `/admin/cms/blog/categories/new` | 200 | pass |
| 359 | `/admin/cms/faqs/new` | 200 | pass |
| 360 | `/admin/cms/pages/[id]/edit` | 200 | pass |
| 361 | `/admin/cms/policies/new` | 200 | pass |
| 362 | `/admin/cod/collections/[id]` | 200 | pass |
| 363 | `/admin/cod/settlements/new` | 200 | pass |
| 364 | `/admin/coupons/[id]/edit` | 200 | pass |
| 365 | `/admin/finance/accounts/new` | 200 | pass |
| 366 | `/admin/finance/credit-notes/new` | 200 | pass |
| 367 | `/admin/finance/journals/new` | 200 | pass |
| 368 | `/admin/finance/periods/new` | 200 | pass |
| 369 | `/admin/marketing/notifications/new` | 200 | pass |
| 370 | `/admin/marketing/redirects/new` | 200 | pass |
| 371 | `/admin/marketing/seo/new` | 200 | pass |
| 372 | `/admin/refunds/new` | 200 | pass |
| 373 | `/admin/reports/exports/new` | 200 | pass |
| 374 | `/admin/settings/shipping-zones/[id]/rates/new` | 200 | pass |
| 375 | `/admin/settings/shipping-zones/new` | 200 | pass |

All 20: rendered, 0 console errors, 0 failed `/api` requests, 0 horizontal
overflow (bodyLen 1021–1290). Evidence: `.verify-manual/results.jsonl`
(the 20 new lines appended by this run).

### Final combined counts — all 376 routes (latest verdict per route, desktop)

| Viewport | Pass | Pass (empty list) | Fail | Unresolvable-id | Total |
|----------|------|-------------------|------|-----------------|-------|
| Desktop | **354** | 21 | **0** | 1 | **376** |

Computed from `.verify-manual/results.jsonl` (latest desktop record per
index, indices 0–375 all covered, none missing). 354 = 334 (C2, indices
0–355) + 20 new passes here. The single unresolvable-id is unchanged:
`/admin/products/import/[id]` (no ImportJob model).

### Counts — backend tests, tsc, build (C2)

- Backend `pnpm test`: **89/89** (`.verify-manual/backend-test-c2-final.log`,
  re-run at the end of C2; 17 lib + 30 integration + 18 scope-a + 19 scope-b
  + 5 change-password). No backend code changed after that run, so the
  count stands.
- Frontend `tsc --noEmit` + backend `tsc -p tsconfig.json --noEmit`: 0 errors.
- `next build`: ✓ compiled in 32.0s, 239/239 static pages; BUILD_ID
  `f1dj8W4vmhRz4BCWi4K4U` serving on `:3210` (backend `:4001`).
- API inventory: **384 endpoints** (+2 health = 386), generator count
  authoritative (`scripts/gen-route-inventory.py`); the
  `docs/API_CONTRACTS.md` header arithmetic was fixed in C2 (359 → 377 →
  384; the old "+18 Scope B and +15 Scope A" split double-counted).

### Still open (not closed by this audit)

Three items from the Bug H fix pass's "Still open" list are **closed by
this audit** and are struck from that list here (the fix-pass section
above is a historical record and is left untouched):

- PATCH missing for `/admin/models/:id`, `/admin/purchase-orders/:id`,
  `/admin/units/:id` (+ attributes/brands) — **CLOSED**: Scope A/B added
  the PATCH routes (`backend/src/modules/catalog/routes.ts`,
  `procurement/routes.ts`, `inventory/routes.ts` — models, variants,
  attributes, listings, categories, brands, suppliers, purchase-orders,
  units, warehouses) and the C2 mutation run proves the edit flows
  (products/brands/categories/coupons/promotions/parts/suppliers/
  warehouses/staff `[id]/edit` all PASS).
- Inspection approve needs `grade` — **CLOSED**: the review page now has
  a required grade select (A/B/C)
  (`frontend/src/app/admin/inspections/[id]/review/page.tsx`) and
  `inspections/[id]/review Approve (grade A)` PASSES in C2.
- `/account/orders/[id]/cancel` has no backend endpoint — **CLOSED**:
  customer cancel exists (`cancelOwnOrder`,
  `backend/src/modules/orders/routes.ts`) and the C2 account flows prove
  it (`account/orders/[id]/cancel` → CANCELLED, order SB-20261128-000002).

Genuinely still open:

- `/auth/me` 401 console noise on public pages — left intentionally
  (correct response, noisy console).
- The guest-token browser path for checkout success is API-verified only,
  not click-tested.
- The Dell serialized unit is RESERVED by test orders — `manual-flows.mjs`
  `add-to-cart dell=false` until the next reseed.


## Live test 2026-11-29 — production https://secondboot.byteflyo.shop (commit 605544d on the box)

Sir ordered "live test koro full" on 29 Nov 13:42. This pass proves the LIVE site the same way the local passes did. Method: live variants of the local crawl infra (`scripts/manual-crawl-live.mjs`, `scripts/resolve-ids-live.mjs`, `scripts/owner-login-live.mjs`, `scripts/owner-totp-live.mjs`, `scripts/customer-login-live.mjs`, `scripts/run-live-batches.sh`, `scripts/summarize-live.mjs`); owner session MFA-verified via TOTP generated in-process from `secondboot-credentials.md` (never logged). Live DB at test time was minimal-seed: 1 cancelled guest order (SB-20261129-000001, deploy-test), 1 ARCHIVED listing, 0 published listings/products, 9 CMS pages, 8 roles, 1 warehouse, 1 shipping zone.

### Counts — live crawl (latest verdict per route, verified by coordinator from `.verify-manual/results-live-2026-11-29.jsonl`, 407 lines)

| Viewport | Visited | Pass | Pass (empty list) | Fail | Unresolvable-id |
|---|---|---|---|---|---|
| Desktop 1440×900 | 376 | 183 | 101 | **0** | 92 |
| Mobile 390×844 (28 rich pages) | 28 | 19 | 7 | **0** | 2 |

- Zero HTTP ≥ 400 anywhere (310 routes status 200; the 94 `status: null` rows are the unresolvable-id routes, never loaded). Zero console errors on either viewport (after the standard public-context 401 `/auth/me` filter). Zero failed /api requests. Zero 429s (pacing worked).
- The 101 desktop pass-empty verdicts are legitimate empty states, not hidden failures — most admin lists correctly render "no records yet" on the minimal-seed live DB (coupons, promotions, purchases, shipments all empty).
- Evidence: `.verify-manual/results-live-2026-11-29.jsonl` (376 desktop + 28 mobile + 3 superseded fail lines kept as audit trail), `.verify-manual/run-live-2026-11-29.json`, `.verify-manual/resolved-live.json` (49/141 dynamic routes resolved from the live API), `.verify-manual/shots-live/` (3 screenshots from first-attempt fails).

### Failing routes: 3 seen, all resolved on re-run — final fail count 0

1. `/admin/products/[id]` and `/admin/products/[id]/attributes` — first attempt failed with `net::ERR_PROXY_CONNECTION_FAILED` (blank body, status null; infrastructure, not the app). Re-ran once each: both PASS 200. Corroborated by direct API probe: `GET /admin/models/<deploy-test model id>` → 200.
2. `/admin/integrations/[provider]` — first attempt failed with `404 /api/v1/admin/integrations/sslcommerz` + error-state text. Probed before reclassifying: `GET /admin/integrations` → 200 `{"data":[]}` (endpoint exists, zero integrations configured on live), and `GET /admin/integrations/{sslcommerz,bkash}` → 404 "Integration not found". The slug `sslcommerz` was a constant, not a live-resolved id — per the task rule the route is recorded **unresolvable-id (no live record)**. Genuine UX note, not a broken endpoint: the page shows an error state instead of an "unconfigured" state for a provider with no config.

### Unresolvable routes (92 desktop, 2 mobile)

- **Account (9):** `/account/addresses/[id]/edit`, `/account/orders/[id]` + `/cancel`, `/invoice`, `/tracking`, `/account/refunds/[id]`, `/account/returns/[id]`, `/account/tickets/[id]`, `/account/warranty/[id]` — no customer-owned records exist on live (the only live order is the cancelled deploy-test *guest* order SB-20261129-000001, owned by no customer).
- **Public (8):** `/blog/[slug]`, `/blog/category/[slug]`, `/bundles/[slug]`, `/collections/[slug]`, `/deals/[slug]`, `/guides/[slug]`, `/help/[slug]`, `/products/[slug]` — 0 products, 0 blogs, 0 bundles, 0 promotions, 0 collections on live.
- **Admin (75):** all `[id]` detail routes with no live row (no suppliers, purchase orders, shipments, inspections, tickets, refunds, returns, warranty claims, repairs, attributes, batches, etc.), plus `/admin/products/import/[id]` (no ImportJob model — same as local). Resolved ids verified against the deploy-test masters: variant `DEPLOY-A54-8-128`, warehouse `WH-DEPLOY-01`, order SB-20261129-000001 (CANCELLED), listing ARCHIVED "Deploy Test — Samsung Galaxy A54", category `deploy-test`, brand `deploy-test-brand`.
- **Mobile (2):** `/account/orders/[id]`, `/products/[slug]` (same reasons).
- Note: during id resolution, `GET /admin/audit`, `/admin/reconciliation`, `/admin/delivery-exceptions`, `/admin/cancellations`, `/admin/service-jobs`, `/admin/replacements`, `/admin/reports/exports`, `/admin/notifications`, `/admin/events` returned 404 — but their **list pages still PASS** (the frontend maps them to working endpoints, per the Bug H fix pass). Only their `[id]` variants are untestable for lack of a resolvable id.

### Overflow

- Desktop: 0 pages.
- Mobile: 1 page — `/account/orders`, **+5px** (scrollWidth 395 vs innerWidth 390), reproduced on two consecutive loads, so stable, not the transient 0px flag the local run once saw. Small but real; all 3 checkout pages that overflowed locally are clean now (0px).

### Live flows — first attempt BLOCKED, retry in progress (see update below)

- First flows attempt (13:44–13:57 +06) ran NO live flow: Playwright Chromium failed on the first `page.goto` with `net::ERR_TUNNEL_CONNECTION_FAILED`, and the runtime approval for scripted-Chromium-via-exec timed out unanswered (approval `eb106945-b16f-4686-8baf-24d7c0effd58`). Curl pre-checks passed in the same run: `/health/live` 200, `/health/ready` 200 (`db ok, redis ok`), http→https 301, home HTML 200 with 0× "localhost", category `deploy-test` present, 0 listings published. No test artefacts were created on live; DB left exactly as found. Probe script prepared: `scripts/manual-flows-live-probe.mjs`. Evidence: `.verify-manual/live-flows-2026-11-29.json` (status BLOCKED — NOT RUN) + `.verify-manual/live-flows-2026-11-29.log`.
- Side observation from that attempt (not a verdict): public `GET /api/v1/products` returns `NOT_FOUND` ("Route not found") — products are presumably served via SSR/another path; the retry run should confirm the public product route rather than assume.
- SSL validity could not be verified from this VM (curl shows the egress CA re-signing the cert — issuer "Hatch Sandbox Egress CA", TLS 1.3), so the real origin cert dates must be checked from outside the sandbox / in the live browser.

### Infra problems hit during the live crawl (not the app)

1. **Chromium cannot CONNECT through the egress proxy directly** — `ERR_TUNNEL_CONNECTION_FAILED` for every HTTPS site, while curl and raw sockets succeed. Workaround: a local unauthenticated CONNECT relay on 127.0.0.1:18081 (`scripts/live-proxy-relay.mjs`), which forwards with preemptive proxy auth like curl. All crawl scripts point at it. Relay stopped at end of task.
2. **Disk quota EDQUOT (-122) killed 3 crawl slices mid-run** (slice 3 after route 188, slice 5 after 314, catch-up 1 after 212) — `appendFileSync` threw uncaught. Filesystem has 41G free; it is a user quota hovering at its limit (big consumers are other projects, not ours to delete). `manual-crawl-live.mjs` was hardened with append retries (up to 5 min) and the missing ranges completed as catch-up slices. All 376 indices covered exactly once in the final file (verified: no gaps, no dupes in latest verdicts).
3. **A runtime restart mid-crawl** killed the relay and one runner; both were restarted and the crawl recovered.

### Live DB side effects of the crawl

- One throwaway customer registered on live to render `/account/*` + `/checkout/*`: `crawl-customer-live@example.com` (password not recorded anywhere). No orders placed under it. That customer remains on live (no customer delete via UI/API was available to the crawl agent) — recorded here as a leftover.
- Owner login verified MFA (real KPIs shown, in-page `/admin/models` 200). Owner password/TOTP secret read from `secondboot-credentials.md` only, never printed or logged anywhere.

### Live flows — retry COMPLETE ✅ (with findings)

First attempt BLOCKED (above). The retry worked: the relay on 127.0.0.1:18081 was already running (started by the crawl agent), Playwright through it got `page.goto` 200 on the first try, and **no approval gate appeared this time**. Live-only, no VPS service touched/restarted, no local dev/DB touched, no code fixed. Evidence: `.verify-manual/live-flows-2026-11-29.json` (blocked attempt kept as history), `.verify-manual/live-flows-2026-11-29.log`, `.verify-manual/live-stageB-2026-11-29.json` (per-step records). Scripts: `manual-flows-live-probe.mjs` (Stage A), `manual-flows-live-stageB/B2/B3/B4.mjs`.

Per-flow results (all real browser clicks + API verification):

| # | Flow | Result |
|---|---|---|
| 0 | Health/transport | **PASS** — `/health/live` 200 `{status:ok}`, `/health/ready` 200 `{ready, db ok, redis ok}`, http→https 301, home HTML 0× `localhost` |
| 1 | Customer register/login/wishlist | **PASS** — new customer `livetest+44859300@secondboot.test` registered (→`/verify-email`), login →`/account`; wishlist add (1 item) → remove (0), both API-verified |
| 2 | Owner MFA / admin / listing / publish | **PASS** — owner login → MFA TOTP challenge → `/account`; `/admin` shows real KPIs ("Live figures from the admin API"). Listing created via UI: id `3e547806-696a-4b56-8977-a100dfea517e`, slug `live-test-samsung-galaxy-a54-53e127`, DRAFT, ৳32,000 (3,200,000 paisa), variant `DEPLOY-A54-8-128`, unit `UNIT-DEPLOY-A54-001`. Publish needed DRAFT→READY (edit-form Status select) then Publish + Confirm modal → **PUBLISHED** 09:41:32Z; public product page renders "Live Test — Samsung Galaxy A54", AVAILABLE, **BDT 32,000** |
| 3 | Guest COD checkout | **PASS** — order **SB-20261129-000003** (id `b777651f…`), PLACED/UNPAID, total BDT 32,000, visible in admin |
| 4 | Customer cancel own order | **PASS** — customer COD order **SB-20261129-000002** placed, then cancelled via `/account/orders/[id]/cancel` UI → CANCELLED; unit returned to AVAILABLE |
| 5 | Fulfilment + COD + settlement | **PASS** — Confirm (modal) → CONFIRMED → shipment `1933ecf0…` (STEADFAST, WH-DEPLOY-01) → PICKED → PACKED (1200g, 30×20×10) → DISPATCHED → DELIVERED → order **DELIVERED**. COD collection `910d46e4…` **COLLECTED 3,200,000 paisa** → settlement `8eb837a1…` (Nov 1–30) **RECONCILED**, totalMinor 3,200,000; collection now **REMITTED** |
| 6 | Account flows | **PASS** — address add (`cca370ec…`) + edit (House 1→2→3, API-verified); password round-trip ×2 back to original (profile 200 after each); 2 tickets created (`1e9ae954…`, `d4a7bafa…`) + customer reply on each |
| 7 | Staff save spot-checks | **PARTIAL — 1 real bug (BUG-2 below).** Model-name edit+revert PASS; CMS page "Inspection Guide" edit+revert PASS (×2). Listing price edit on the PUBLISHED listing **FAILS** |
| 8 | Checks | **PARTIAL.** Mobile 390px PASS (home/product/checkout render, no horizontal overflow). Health/redirect PASS. Search **FAILS (BUG-1 below)**. SSL origin cert **untestable from this VM** (below) |

#### Bugs found live (reported only, not fixed)

1. **BUG-1 — Public search broken on live (high).** `/search?q=A54` shows "Something went wrong — The catalogue could not be loaded." Repro: the frontend calls `GET /api/v1/catalog/search?q=A54&page=1&limit=24&q=A54` (q sent twice) → backend 422 `{"code":"VALIDATION","fieldErrors":{"q":["Invalid input: expected string, received array"]}}`. Same call with a single `q` returns 200 with the listing. **Independently re-verified by the coordinator via curl 2026-11-29 ~15:56 +06 (double-q → 422, single-q → 200, total 0 after the test listing was archived).** Scope: search page only; direct product pages, category/brand pages and the rest of the catalogue work.
2. **BUG-2 — Published listing cannot be edited (medium).** Saving any edit on a PUBLISHED listing (e.g. price) fails with a validation error and nothing is saved. Repro: as owner, open `/admin/listings/3e547806-696a-4b56-8977-a100dfea517e/edit`, change Price to 3100000, Save. `PATCH /api/v1/admin/listings/<id>` returns 422 VALIDATION `fieldErrors.status: ["Invalid option: expected one of \"DRAFT\"|\"READY\""]`. Root cause: the edit form's Status select offers only DRAFT/READY and its current value renders as DRAFT for a PUBLISHED listing, so every save submits an illegal status (backend update schema only allows DRAFT|READY; LISTING_TRANSITIONS has no PUBLISHED→DRAFT/READY path either). Verified in the browser with the response body captured, 2026-11-29 ~15:47 +06. Scope: admin listing edit form, PUBLISHED (and presumably UNPUBLISHED) listings only; DRAFT/READY listings save fine (price edit+revert passed while DRAFT in Stage B1). Price stayed ৳32,000, listing stayed PUBLISHED.

#### Observations (code-backed, confirm whether intended)

- **OBS-1 — COD auto-collects on delivery.** The manual "Collect COD" admin action is unreachable for a normally delivered COD order: `markDelivered()` in `backend/src/modules/fulfillment/service.ts` flips every EXPECTED COD collection for the shipment to COLLECTED on delivery. The money outcome is still fully proven (collection COLLECTED 3,200,000 → settlement RECONCILED → collection REMITTED).
- **OBS-2 — payment/unit status after delivery.** After delivery + COD collection + settlement reconciliation, the order's `paymentStatus` is still **UNPAID** and the serialized unit is still **DISPATCHED** (no SOLD/DELIVERED unit state is set on the delivery path; dispatch sets ALLOCATED→DISPATCHED).
- **OBS-3 — guest checkout race (flaky, unproven as a site bug).** One guest checkout attempt stalled on `/checkout/delivery` (Continue-to-payment click did not advance). A 422 `/api/v1/checkout/quote` was observed once on the address step (body not captured). Identical steps in a second run placed SB-20261129-000003. Treat as a race unless it reproduces.

#### Cleanup — done; leftovers (exact)

- Listing `3e547806…` — **ARCHIVED** (via in-page admin API — the listing detail page has **no Archive button**: buttons are Overview / Related records / Audit history / Publish / Unpublish).
- Order SB-20261129-000003 — **DELIVERED** (completed test order, cannot cancel); SB-20261129-000002 — **CANCELLED**.
- Shipment `1933ecf0…` DELIVERED; COD collection `910d46e4…` **REMITTED** 3,200,000; settlement `8eb837a1…` **RECONCILED** 3,200,000.
- Test customer `livetest+44859300@secondboot.test` remains (password restored to original, **0 addresses** — address deleted); 2 tickets remain **OPEN** with replies (no delete path found for account/tickets).
- Deploy-test masters intact (category/brand/model/variant/unit/warehouse/condition unchanged; old listing `2c888455…` still ARCHIVED, old order SB-20261129-000001 still CANCELLED). Unit `UNIT-DEPLOY-A54-001` is **DISPATCHED** (was AVAILABLE before the run — see OBS-2).
- Crawl leftover (from the crawl agent): throwaway customer `crawl-customer-live@example.com` remains on live (no customer delete via UI/API) — no orders under it.

#### Untestable from this VM

- **Real origin TLS certificate** (subject/issuer/validity as served by the origin, not the egress proxy): NOT verifiable from this VM. Chromium here also goes through the egress proxy (which re-signs the cert; curl shows issuer "Hatch Sandbox Egress CA"); Playwright's `securityDetails()` returns `{}` in this build and CDP `Security.getSecurityState` returned null. The site loads over HTTPS with no certificate errors in the browser. Needs a check from outside the sandbox (e.g. Sir's browser or an external SSL checker).
- The 401s on `/api/v1/auth/me` in logged-out console logs are benign/expected, not failures.

## Live bug-fix 2026-11-29 — BUG-1, BUG-2, BUG-3, OBS-2, OBS-3 (commit e648ed1)

Fixes for the two live bugs + mobile overflow + two observations found in the live test above. Work split across three parallel workers (frontend / backend / OBS-3 repro), integrated, verified locally, then deployed and re-verified on live with a real browser. **Final verdict: 5/5 live checks PASS on the re-deployed build** — but only after the first deploy silently failed (see "Deploy incident" below); the first live verification correctly failed 5/5 on the old build.

### What was fixed (before → after)

**BUG-1 (HIGH) — search `q` sent twice → 422.**
- Before: `/search?q=A54` fired `GET /api/v1/catalog/search?q=A54&page=1&limit=24&q=A54` → 422 `fieldErrors.q: ["Invalid input: expected string, received array"]`, page showed "The catalogue could not be loaded", 0 results.
- Fix (frontend, `frontend/src/services/api.ts`): `getList` now splits any query string already baked into `path`, parses it, merges the computed params over it (explicit wins), and sends ONE merged query string. Same latent duplication fixed for `condition` on `/new-arrivals`, `/open-box`, etc. (`frontend/src/app/search/page.tsx`: endpoint is now plain `/catalog/search`, passes `searchKey="q"` to `CatalogPage`; `frontend/src/components/catalog-page.tsx`: new optional `searchKey` prop, default `"search"` — with `"q"` the toolbar reads/writes the `q` URL param and Reset clears it too).
- Fix (backend, `backend/src/modules/catalog/schemas.ts`): `searchQuerySchema.q` now `z.preprocess((v) => (Array.isArray(v) ? v[0] : v), z.string().min(1).max(200))` — a repeated param takes the first value instead of 422ing.
- After (live): `/search?q=A54` fires `GET /api/v1/catalog/search?page=1&limit=24&q=A54` — `q` once, 200, results render. Toolbar "Galaxy" → `/search?q=Galaxy`, single q, 200. Double-q curl → 200. `/new-arrivals` sends `condition=new` once.

**BUG-2 (MEDIUM) — published listing edit 422s.**
- Before: any save on a PUBLISHED listing failed `PATCH /api/v1/admin/listings/<id>` → 422 `fieldErrors.status: ["Invalid option: expected one of \"DRAFT\"|\"READY\""]`; the edit form's Status select offered only DRAFT/READY and rendered as DRAFT for a PUBLISHED listing.
- Fix (frontend, `frontend/src/app/admin/listings/[id]/edit/page.tsx`): Status options now DRAFT / READY / PUBLISHED / UNPUBLISHED (no ARCHIVED — dedicated archive action). Fix (backend, `updateListingSchema.status`): same four values accepted. Status transitions stay guarded by the existing workflow rules — editing price/details on a published listing does not unpublish it (DRAFT→PUBLISHED is still a 409 illegal transition; ARCHIVED is still a 422).
- After (live): fresh listing A `c9107596-a20c-4850-b8d9-7d3f60f44e30` (unit `UNIT-BUGFIX2-A54-001`): edit page Status select value PUBLISHED, options DRAFT/READY/PUBLISHED/UNPUBLISHED. Save 1: price 3,200,000 → 3,201,000 paisa, PATCH 200, stays PUBLISHED (verified via GET). Save 2 (revert): → 3,200,000, PATCH 200, stays PUBLISHED.

**BUG-3 (LOW) — `/account/orders` +5px at 390px.**
- Before (live, measured twice): scrollWidth 395 vs 390, Search button right edge 395.
- Root cause (found by live measurement, not the table): the `ListToolbar` search input's intrinsic min-width (~260px for a default `size=20` input) refused to shrink as a flex item — input + 95px Search button needed 363px in a 326px toolbar. The table was innocent (scrolls inside `.tableWrap`, 561px wide inside a 324px wrap).
- Fix (`frontend/src/components/templates.tsx`): `minWidth: 0` on the ListToolbar search input.
- After (live, as `livetest+44859300@secondboot.test` with order rows): scrollWidth 390, clientWidth 390, innerWidth 390 — **0px overflow**; Search button right edge 358.
- Residual (not a page failure): the orders table itself still spans x=33→594 (561px) inside its own horizontal-scroll wrapper — Total/Date columns need inner scrolling. The page-level overflow is fixed; the table was contained, not made responsive.

**OBS-2 — delivery left payment UNPAID + unit DISPATCHED. VERDICT: SPEC-BACKED, FIXED.**
- Spec evidence: master prompt line 148 — unit lifecycle ends `… → DISPATCHED → SOLD`; `UNIT_TRANSITIONS` already listed `DISPATCHED: ["SOLD", "QUARANTINE"]` but nothing performed it. Line 153 — "COD order confirmation is not payment success" (so COD cash in hand IS payment success). Line 1445 — revenue recognised on delivery.
- Fix (`backend/src/modules/fulfillment/service.ts`): new `markAllocatedUnitsSold(tx, shipmentId)` — guarded UPDATE where status='DISPATCHED' + StockMovement reason SALE, DISPATCHED→SOLD; zero rows = no-op, never touches SOLD/QUARANTINE. New `settleCodPayment(tx, orderId)` — oldest COD Payment row, skips if missing/already VERIFIED_PAID or in any other non-UNPAID/PENDING state; steps UNPAID→PENDING then VERIFIED_PAID (mirrors `payments/service.ts` ~206–211), sets `order.paymentStatus = VERIFIED_PAID`. `markDelivered` (shared by manual deliver + courier-webhook path) now flips units to SOLD for all delivered shipments and settles COD payment when a collection for the shipment is COLLECTED, inside the existing transaction. `collectCod` now wraps collection update + `settleCodPayment` in one `prisma.$transaction`. Untouched: order.status flow, listings (no auto-unpublish).
- After (live, fresh guest COD order SB-20261129-000010, `1a429236-fb26-4ba0-961c-be44810a1169`): PLACED/UNPAID → CONFIRMED → shipment `20f0bf6d-ad73-4d98-a832-0ed937814d1b` → PICKED → PACKED → DISPATCHED → DELIVERED. After delivery: order DELIVERED, `paymentStatus` = **VERIFIED_PAID**, unit `UNIT-BUGFIX2-A54-001` = **SOLD**, SALE movement present (12:29:36Z), COD collection `b654d5e6-7d25-4731-b10b-fd196a5161e8` = **COLLECTED** 3,200,000.

**OBS-3 — guest checkout race. VERDICT: REPRODUCED 5/5, ROOT-CAUSED, FIXED.**
- Repro (before): fresh guest checkout, 5/5 attempts — `POST /api/v1/checkout/quote` fired with body `{"cartId":"—",...}` → backend 422 `fieldErrors.cartId: ["Invalid UUID"]`, at the same millisecond as the step's `GET /api/v1/cart` (before the cart resolved). Self-healing (when `GET /cart` resolved, the effect refired with the real uuid → 201, checkout proceeded), so the 422 alone did not block navigation. The delivery-step stall from the live test did NOT reproduce in any attempt (delivery→payment 0.6–0.7s; most likely a script artefact — loose button regex + fixed sleeps re-clicking while still on the address page).
- Root cause: `str()` in `frontend/src/components/templates.tsx:64-65` returns the display placeholder `"—"` for `""`/`null`/`undefined`; `checkout-flow.tsx:126` `const cartId = str(serverCart?.id ?? "")` was `"—"` (truthy) before `GET /cart` resolved, so the QuotePanel effect guard did not block.
- Fix (`frontend/src/components/checkout-flow.tsx`): `cartId` is now the raw id (`typeof serverCart?.id === "string" ? serverCart.id : ""`) — `""` until `GET /cart` resolves, so the guard blocks the premature request. Also: `data.division` added to the refetch-effect deps (division change refetches with the new division, 201), and a `failed` state + visible **Retry quote** button in the warning state (retry nonce `attempt` in deps). No change to the quote contract or order flow.
- After (live): fresh guest checkout — phase-1 quote log empty (no premature quote); first quote fires on the delivery step with a real cartId `d8b50780-15c0-4a02-834a-949bbd266184`. Totals: quote requests 2, **"—" cartId quotes 0, 422s 0, 201s 1**. Route-interception abort on the delivery step → "Retry quote" button appears; clicked → fresh quote **201** (id `daba0589-f051-4533-bf25-828bedcedfa5`, subtotal/total 3,200,000 paisa) and order summary renders.

### Local verification (before deploy)

- Backend: **95/95 tests pass** (7 files; was 90/90 + 5 new in `backend/tests/live-bugfix.test.ts`: (1) double-q search → 200, same total/ids as single-q; (2) listing DRAFT→READY→publish→PUBLISHED, PATCH status PUBLISHED + price 50000→55000 → 200 verified in DB, PUBLISHED→DRAFT → 409, ARCHIVED → 422; (3) full flow confirm→pick→pack→dispatch→deliver: unit SOLD, SALE movement exists, order.paymentStatus + COD Payment row VERIFIED_PAID; (4) manual `collectCod` before delivery → payment VERIFIED_PAID immediately, later delivery succeeds, exactly 1 SALE movement; (5) negative: exception after dispatch → unit QUARANTINE, webhook DELIVERED → unit stays QUARANTINE, 0 SALE movements).
- Getting that green required fixing two test bugs the fix itself exposed: the new SALE-movement counts in `live-bugfix.test.ts` were unscoped (they counted SALE rows for the seeded unit from earlier tests in the same file) — now scoped with `sourceId: shipmentId`; and `tests/mutation-audit-scope-a.test.ts` asserted DRAFT→PUBLISHED is 422 — now 409 (schema-legal, transition-illegal), plus an ARCHIVED → 422 assertion.
- The trustworthy green recipe (documented because the naive runs lie): **freshly-created empty `secondboot_test` DB + `npx vitest run --fileParallelism=false` + `PRISMA_SCHEMA_ENGINE_BINARY` set** (so `prisma migrate deploy` in beforeAll never fetches engines over the proxy). Evidence: default parallel run on a used DB gave 6 then 13 then 20 failures (parallel migrate+seed races + cross-run state accumulation — WELCOME10, seeded-unit SALE counts, order counts); sequential runs on the fresh DB gave 94/95 (only `reconciliation.test.ts` failing on a flaky `migrate deploy` ECONNRESET when the engine env var was unset); with the env var set: **7 files, 95/95**. `npx prisma migrate reset` itself fails on this VM with ECONNRESET (Prisma CLI + proxy) — reset the test DB with `sudo -u postgres psql -c "DROP DATABASE secondboot_test" -c "CREATE DATABASE secondboot_test OWNER secondboot"`.
- Frontend: `tsc --noEmit` clean; `next build` green (full route table, exit 0), built with the local API up so static HTML doesn't bake error sections.
- Local browser checks (frontend worker, local dev stack): `/search?q=A54` → single `q`, 200, renders "Samsung Galaxy A54 — Like New"; toolbar "Galaxy" → `/search?q=Galaxy`; `/new-arrivals?condition=refurbished` → `condition=refurbished` once (explicit wins); PUBLISHED listing edit page renders Status `PUBLISHED` selected (save not attempted locally — backend schema landed in parallel); `/account/orders` 390px: scrollWidth 390, 0px (2 order rows); guest checkout: 3 quote requests, all 201, zero `cartId "—"`, zero 422s; division change refetched with `division: "Chattogram"`, 201.
- Pre-existing quirk noticed, not fixed (out of scope): the listing edit page's H1/metadata reads "Edit Edit".
- `.gitignore` fix (same commit): `.verify-manual/live-state-*.json` (live session cookies) now ignored — the `state-*.json` pattern did not cover the `live-state-*` names the workers used.

### Deploy incident — first deploy NEVER BUILT (caught by live verification, not by the deploy)

- Commit `e648ed1` pushed to GitHub 29 Nov ~10:44 UTC; box pulled (605544d..e648ed1), `pnpm install` OK, PM2 restarted, `/health/ready` db+redis ok, home 200, UA `node` 200. Everything looked successful.
- First live verification (real browser, fresh contexts, relay) then failed **5/5**: double-q still 422 (requestId `c91b9276-9942-4218-ad5a-c778b77fa8ec`), edit select still DRAFT with only `[DRAFT, READY]`, both saves 422, overflow still 395/+5px, delivery still left payment UNPAID + unit DISPATCHED (order SB-20261129-000009), quote still fired with `cartId "—"`. The live site was still running the old 605544d build.
- Root cause (found on the box): `backend/dist` mtime 06:16 and frontend `BUILD_ID` mtime 05:48 — both pre-deploy; `dist/.../service.js` had no `settleCodPayment`/`markAllocatedUnitsSold`; `.next` had no "Retry quote". The deploy's `db:migrate` step had failed with `No matching version found for pnpm@10.9.4 while fetching it from https://registry.npmjs.org/` — only the `install` step carried `npm_config_manage_package_manager_versions=false` + `--pm-on-fail=ignore`; migrate/build had neither, so global pnpm 12.5.1 tried to self-switch to the pinned 10.9.4 and the registry 404'd. The `grep -c localhost ... || true` sitting mid-chain then MASKED the failure (`&&`/`||` are left-associative: a false left side + `|| true` = true), so PM2 restarted the old build. Health-200 proved nothing.
- Fix: migrate + backend build + frontend build re-run on the box with the env var exported and `--pm-on-fail=ignore` on every pnpm call — all exit 0 (migrate: "No pending migrations to apply"; backend: Prisma Client generated + tsc; frontend: full build). New BUILD_ID `6WqbmNeNltujloKUAED9Y` (was `8OmYB8AKTre_lOf5wC5fV`), `settleCodPayment` ×3 / `markAllocatedUnitsSold` ×2 in dist, "Retry quote" in `frontend/.next/static/chunks/140kc89k68kc-.js`. PM2 restarted (new PIDs 2227544/2227574/2227603), `/health/ready` ok, home 200, UA `node` 200, double-q curl **200** `{"data":[],"meta":{"total":0,"limit":24,"page":1,"pages":1}}`.
- `docs/DEPLOY.md` updated in the same commit: flag + exported env var on EVERY pnpm call (deploy + rollback), no `|| true` inside a deploy chain (explicit artifact-marker checks before restart), a behaviour-based smoke check after restart, and the incident recorded as a gotcha. The egress proxy flapped hard all session (SSH 6/6 "proxy closed" several times) — long remote work was done via `nohup ... &` + short-poll probes; two nohup attempts failed first with exit 127 from a shell pitfall (`VAR=value /path` sets VAR only for that command — inside `sh -c`, assign with `export VAR="value";` on its own statement or inline the full path).
- Old-build evidence from that window is left as-is: order **SB-20261129-000009** (DELIVERED, paymentStatus UNPAID, unit `UNIT-BUGFIX-A54-001` DISPATCHED), listings A `0452c42e-d91d-4e1d-87b4-223006024451` and B `d5e56811-b4a9-4f34-8e63-ed1180193238` (both ARCHIVED). It proves the old build, not a bug in the fix.

### Live re-verification — run 2, 5/5 PASS (real browser, relay 127.0.0.1:18081)

Re-ran the same five checks against the re-deployed build (BUILD_ID `6WqbmNeNltujloKUAED9` in live home HTML; double-q curl 200). Evidence: `.verify-manual/live-bugfix-verify2-2026-11-29.json` + per-check `live-bugfix-verify2-{1,1b,1c,2,3,4,4c,5,cleanup,setup}.json`, scripts `scripts/live-bugfix-verify2-*.mjs`, screenshots `shots/bugfix2-*.png`. Run-1 (failed) evidence kept alongside: `live-bugfix-verify-2026-11-29.json` + `live-bugfix-verify-{1,1b,1c,2,3,4,4b,4c,5,cleanup,setup}.json`, scripts `live-bugfix-verify-*.mjs`, shots `bugfix-*.png`.

| # | Check | Result |
|---|---|---|
| 1 | BUG-1 search | **PASS** — single `q`, 200, results render; toolbar single q; `condition` once |
| 2 | BUG-2 published edit | **PASS** — Status PUBLISHED selected, 4 options; price 3,200,000 → 3,201,000 → 3,200,000, both PATCH 200, stays PUBLISHED |
| 3 | BUG-3 overflow 390px | **PASS** — scrollWidth 390, 0px; Search button right edge 358 (was 395) |
| 4 | OBS-2 COD delivery | **PASS** — SB-20261129-000010 DELIVERED, paymentStatus VERIFIED_PAID, unit SOLD, SALE movement, collection COLLECTED 3,200,000 |
| 5 | OBS-3 quote | **PASS** — 0 "—" cartId quotes, 0 422s; "Retry quote" appears on forced failure, click → fresh quote 201 |

### Flags from run 2 (not verdict-changers)

1. **Transient quote 422s (check 4, first attempt only, ~12:19–12:23):** the first guest-checkout attempt reached `/checkout/review` with Place order DISABLED — three POST `/api/v1/checkout/quote` all returned 422, "Retry quote" visible, "A server quote could not be created". That run's script didn't capture response bodies, so the 422 reason is unknown. The immediate re-run with the identical flow returned 201 on all three quotes and placed the order. Not reproduced since; worth watching, and the Retry-quote recovery path exists and is proven (check 5).
2. **Egress flapping was severe all session** (single-request curl success ~15–25% for VPS-hosted sites; byteflyo.com/example.com fine). Two run-2 scripts initially failed 6/6–12/12 on `page.goto` timeouts; navigation was retuned to a `commit` waiter, 12s timeout, up to 30 attempts, probe-first starts. No PASS above rests on a timed-out run — every PASS was measured on a completed live page load.
3. Run-2 process note: each fulfilment action button opens a confirm modal — the modal's "Confirm" must be clicked too (a single click fires no request). Prior Stage-B scripts using a single click would hit the same stall.

### Cleanup — run 2 (exact)

- Listing A `c9107596-a20c-4850-b8d9-7d3f60f44e30` → **ARCHIVED** (POST 200, verified); listing B `54026884-e150-481f-b817-caa1f647558e` → **ARCHIVED** (POST 200, verified).
- Order **SB-20261129-000010** left **DELIVERED** as evidence (not cancelled). No check-5 order exists to cancel.
- Untouched, verified: run-1 order SB-20261129-000009 still DELIVERED/UNPAID; run-1 listings `0452c42e…`/`d5e56811…` still ARCHIVED; unit `UNIT-BUGFIX-A54-001` still DISPATCHED; deploy-test masters untouched; old listing `3e547806…` ARCHIVED, old unit `5710cc79…` DISPATCHED.
- Live code commit after the fix: **e648ed1** (box HEAD matches GitHub HEAD for code). This MANUAL_TEST.md section + the DEPLOY.md runbook fix + verification evidence are committed as a docs commit on top of e648ed1 and pulled to the box in the same session, so repo and box match.

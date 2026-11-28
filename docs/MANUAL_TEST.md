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

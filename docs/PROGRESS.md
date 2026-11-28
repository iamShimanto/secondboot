# SecondBoot — Progress Log

## 2026-11-28 12:0x +06 — M0 started (Sir's order)
- Spec read in full (Parts I + II, §§0–18, 356 route templates).
- Repo initialized: `~/workspace/secondboot`, git init, pnpm workspace root, `.env.example`, `docker-compose.yml` (postgres/redis/minio/backend/worker/frontend).
- Local PostgreSQL 16 DB created: `secondboot` (+ extensions pg_trgm, pgcrypto), user `secondboot`. `secondboot_test` to be created by backend setup. Redis local reachable (PONG). No Docker on this VM — Compose provided for deployment/other machines; local services used here.
- Pinned versions verified via npm registry: Next 16.4.6, React 19.3.1, Express 5.3.0, Prisma 7.10.1, Zod 4.6.7, TS 5.9.3, RTK 2.15.0, Vitest 5.1.2, BullMQ 6.7.10, argon2 0.45.2, otplib 13.6.0.
- Decisions recorded in `docs/DECISIONS.md` (ADR-001…010).
- Work split: backend agent (Prisma + Express + seed + tests) and frontend agent (Next app + 356 routes + design system) running in parallel; integration/verification by coordinator after handoffs.

## 2026-11-28 13:12 +06 — FRONTEND DONE ✅ (verified by coordinator)
- `find frontend/src/app -name page.tsx | wc -l` = **356** (58 public/customer + 28 account + 270 admin, §15 manifest); `frontend/.next/BUILD_ID` exists.
- Frontend agent reported: `npx tsc --noEmit` 0 errors, `pnpm lint` OK, `next build` exit 0 (Turbopack, `experimental.cpus:1`, NODE_OPTIONS max-old-space 3072 — first webpack build OOM-killed on 6GB VM), Playwright **16/16** (8 smoke × desktop 1440 + mobile 390).
- Live-verified vs running backend seed: home renders real devices, product detail "Samsung Galaxy A54 — Like New", BDT 32,000, 30 days warranty; add-to-cart worked (CSRF double-submit `sb_csrf` + `X-CSRF-Token`, itemCount 1).
- Frontend gaps for backend: `GET /catalog/search/suggestions`, `GET /catalog/collections`, `GET /catalog/deals`, `GET /catalog/brands/:slug` returned 404 — pages show real API error state, no fake data. Listings return only `primaryMediaKey` (no public image URL yet) — cards show honest no-photo state. Checkout/order placement, account/admin mutations, payments/webhooks not yet live-verified end-to-end.
- Servers stopped by frontend agent (ports 3000/3100 occupied by Scissor site; it tested on 3210).
- Backend agent still running (started ~11:57, ~73 min at 13:12) — awaiting its handoff before integration verification (M9).

## 2026-11-28 13:21 +06 — BACKEND DONE ✅ (coordinator re-verified, not just agent-reported)
- Backend agent completed (4 of its 7 sub-workers errored mid-run, 3 completed — coordinator reconciled; final report stands).
- **Coordinator re-ran `pnpm test` in backend: 28/28 passed (17 unit + 11 integration, 2 files, 21.5s)** — including concurrent serialized double-sale (exactly 1 order succeeds) and concurrent quantity checkout (no oversell), idempotency repeat, auth + staff MFA_REQUIRED.
- **Live server check by coordinator:** `/health/live` 200, `/health/ready` 200 (`db ok, redis ok` — Redis had died, backend agent restarted it), `GET /api/v1/catalog/products` 200 with real seed data (USB-C Cable ৳450, etc.). 153 tables after clean-DB migrate (per agent docs).
- **Known gaps (verified on disk / live, in docs/IMPLEMENTATION_PLAN.md):** PriceHistory never written (0 rows — `GET /admin/prices` empty); checkout does not yet call `redeemCouponAtomic` (coupon redeem exists, unwired); no expiry sweeper for lapsed promotions/coupons (redeem enforces window, cosmetic); missing public endpoints — `GET /catalog/search/suggestions`, `/catalog/collections`, `/catalog/deals`, `/catalog/brands/:slug` all 404 live (frontend shows real error state); `/content/pages` list 404 — contract is only `/content/pages/:slug` (+ blogs/faqs/homepage/policies). Email/SMS local adapters only; SSLCommerz sandbox + courier manual, NOT live-verified; no domain/prod deploy.
- Fix pass for the gap list spawned after this entry (small focused agent) — then final M9 integration verification.

## 2026-11-28 13:51 +06 — FIX PASS DONE ✅ + M9 VERIFIED BY COORDINATOR — SecondBoot v0.1.0 COMPLETE (local, not deployed)
- Fix agent fixed all 6 gaps: suggestions/collections/deals/brands/:slug + content/pages list, PriceHistory (new migration 20261128133000, previousPriceMinor+effectiveAt), checkout now calls redeemCouponAtomic in-order-tx (WELCOME10 perCustomerLimit 1), expiry sweeper expirePromotionsAndCoupons (BullMQ hourly + in-process), seed specs for laptop/phone + new LG UltraGear 27GP850 monitor.
- **Coordinator re-ran `pnpm test`: 37/37 passed (17 unit + 20 integration)** — incl. WELCOME10 once-per-customer 409 on second order, price-history row test, sweeper test.
- **Coordinator live smoke (backend :4000, stopped cleanly after):** /health/ready 200 (db+redis ok); suggestions?q=galaxy 200, collections 200, deals 200 (arithmetic verified by agent: 4,200,000−420,000=3,780,000), brands/dell 200, content/pages 200 (6 pages), catalog/products 200 (LG monitor listed). PriceHistory = 0 rows in dev DB — expected: fresh reseed after VM restart, no price change since; writes are covered by the passing integration test.
- **Incident mid-fix-pass:** VM restart ~13:29 wiped apt Postgres/Redis + global pnpm (outside ~); fix agent restored them (apt replay + redis-server + role/DBs + pnpm 10) and re-seeded + re-ran everything green. Lesson recorded in docs/TESTING.md "Environment restore".
- Frontend: 356 routes, build green, Playwright 16/16 (earlier). Backend: 303 API routes, 153 tables.
- Git committed: `afaa9f2 SecondBoot M0-M9...` (511 files, local only — NOT pushed, no remote configured, no deploy).
- Remaining honest limits (no live readiness claimed): SSLCommerz sandbox + courier manual adapters NOT live-verified (need real creds); email/SMS local adapters only; no domain, no production deploy; listings have no public image URL yet (only primaryMediaKey); checkout/account/admin mutations + payments/webhooks not yet live-verified end-to-end (wired to contract, tested at API level only).

## 2026-11-28 17:14 +06 — MANUAL CLICK-THROUGH DONE (Sir's order) — 165/356 desktop FAIL, Bug H found
- Crawl: all 356 desktop (1440) + 28 mobile rich pages (390), real seed ids, 184 click-throughs, 0 click failures. Counts verified by coordinator from `.verify-manual/results.jsonl`: desktop **120 pass + 17 pass-empty + 165 fail + 54 unresolvable-id**; mobile **26 pass + 2 pass-empty, 0 fail**. Commit 031ad5f. Key flows passed with real clicks: register→login→mixed cart (serialized Dell + quantity cable)→COD checkout→order SB-20261128-000005 PLACED; owner login→MFA→admin KPIs.
- **Bug H (NOT fixed yet):** admin frontend written against endpoint names backend never implemented — 138 pages call non-existent paths (nested /admin/inventory/units vs flat /admin/units etc.), 25 call paths existing only as POST/PATCH (no GET list/detail), 2 real backend 500s (/admin/orders/cancellations, /admin/orders/queue swallowed by /admin/orders/:id). Public storefront healthy except 4 account sub-pages (invoice/tracking/refunds/sessions endpoints missing).
- Fixes made IN the pass (re-crawled, verified): dashboard KPIs, /search empty-query 422, detail-template-for-list ×3, 6 CMS pages + blog publish, mobile checkout overflow, getJson retry + rebuild with backend up. Backend tests 39/39.
- Fix pass for Bug H spawned 17:14 (frontend endpoint corrections + backend GET routes + seed for 54 + checkout-success verify + rate-limiter server-to-server exemption), re-crawl all 356 after. Full table in docs/MANUAL_TEST.md.
- **2026-11-28 19:32 +06 — BUG H FIX PASS DONE ✅, re-crawl 0 fails (commit 4186496):** latest-verdict counts verified by coordinator from `.verify-manual/results.jsonl` (lines 385–779, latest per route wins): desktop **326 pass + 29 pass-empty + 0 fail + 1 unresolvable** (`/admin/products/import/[id]` — no ImportJob model, page renders the export-jobs list without an id); mobile 28/28 pass. Fixes: ~70 frontend endpoint= corrections (199-row mapping in `.verify-manual/bugh-frontend-mapping.md`), 56 new backend GET routes (API inventory 303 → 359), 2 backend 500s fixed, seed fixtures for the 54 routes, checkout-success guest token fix (order SB-20261128-000003 PLACED, no warning), rate limiter exempts valid X-Internal-Token. Backend tests **47/47**, tsc clean, build 356 routes. **Still open (not closed):** PATCH missing for /admin/models, /admin/purchase-orders, /admin/units (edit forms load, save 404s) + same class for attributes/brands; inspection approve needs grade (detail action 422s); /account/orders/[id]/cancel has no backend endpoint; /auth/me 401 console noise on public pages (intentional).

## Milestones
- [x] M0 Greenfield initialization (baseline + scope)
- [x] M1 Foundation
- [x] M2 Dynamic PIM
- [x] M3 Procurement/inventory
- [x] M4 QC/repair/publication
- [x] M5 Storefront/customer
- [x] M6 Payments/fulfillment
- [x] M7 After-sales
- [x] M8 Owner operations
- [x] M9 Release

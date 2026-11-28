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

## Milestones
- [x] M0 Greenfield initialization (baseline + scope)
- [ ] M1 Foundation
- [ ] M2 Dynamic PIM
- [ ] M3 Procurement/inventory
- [ ] M4 QC/repair/publication
- [ ] M5 Storefront/customer
- [ ] M6 Payments/fulfillment
- [ ] M7 After-sales
- [ ] M8 Owner operations
- [ ] M9 Release

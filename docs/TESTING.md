# SecondBoot — Testing (backend)

## Manual click-through test — all 356 pages (2026-11-28)

Full method, counts, failure list and fixes: [`docs/MANUAL_TEST.md`](MANUAL_TEST.md).
Crawler + flows live in `scripts/manual-crawl.mjs` / `scripts/manual-flows.mjs`,
raw results in `.verify-manual/results.jsonl`.

**Final counts (2026-11-28): desktop 356/356 visited — pass 120, pass-empty 17,
fail 165, unresolvable-id 54; mobile (28 rich pages, 390×844) — pass 26,
pass-empty 2, fail 0.** 184 list click-throughs, 0 failed. Backend `pnpm test`
39/39 green; frontend `tsc --noEmit` clean.

Headline finding (Bug H, not fixed — needs a dedicated pass): the admin
frontend calls ~70 API endpoints the backend never implemented (138 failures
call a path that does not exist at all, 25 more call a path that exists only
as POST/PATCH with no GET list/detail). Fixed in this pass: dashboard KPIs,
`/search` empty-query 422, three detail-template-for-a-list pages
(redemptions, customer notes, warehouse bins), 6 CMS page slugs + blog
publish, mobile checkout overflow, home-page `getJson` retry.

## How to run
```bash
cd backend
pnpm test                  # unit (src/**/*.test.ts) + integration (tests/**/*.test.ts)
pnpm test:unit             # unit only
pnpm test:integration      # integration only (real PostgreSQL secondboot_test)
pnpm typecheck             # tsc --noEmit (src) + tsc -p tsconfig.seed.json --noEmit (seed)
pnpm db:migrate            # prisma migrate deploy (dev DB)
```
Prisma CLI commands need `PRISMA_SCHEMA_ENGINE_BINARY=$HOME/.cache/prisma-engines/schema-engine`
(see docs/DATABASE_SCHEMA.md) — `pnpm build` and `pnpm db:migrate` export it
automatically when that file exists (this VM's egress proxy blocks Prisma's
Node-TLS engine download; on a normal network the download works and the
export is a no-op). Integration tests migrate + seed the test DB themselves
in `beforeAll` (they set the variable explicitly).

## Unit tests — `backend/src/lib/lib.test.ts` (17 tests)
Money (paisa conversion, half-up rounding, percent discounts, exact discount
allocation across lines), BD phone normalization (+880), IMEI Luhn + check digit,
state machines (unit/order/payment/return/listing transitions incl. illegal ones),
dynamic attribute validation (required/range/select), RBAC registry (owner = all
permissions; technician ≠ finance.approve / quality.approve).

## Integration tests — `backend/tests/integration.test.ts` (real PG, Supertest)
- Auth flow: register → login → me (no passwordHash) → logout → me 401;
  wrong password 401; forgot-password does not enumerate.
- MFA: staff login without verified factor → 403 `MFA_REQUIRED`; enroll →
  confirm (TOTP from the returned secret) → challenge → me 200.
- RBAC: customer GET `/admin/orders` → 403; POST `/admin/categories` → 403;
  unauthenticated admin → 401.
- Catalog: category without slug → 422; parent cycle (child as parent) → 422.
- Atomic checkout (real DB, parallel requests, asserted persisted state):
  - concurrent serialized double-sale → exactly one 201, one 409; one order,
    unit `RESERVED`.
  - concurrent quantity checkout → no oversell; available balance never negative.
  - mixed-cart failure → 409, no order, no reservation.
  - idempotency: same key+payload → 200 same order number; same key+different
    payload → 409.
  - reservation expiry: backdated reservation → `expireReservations()` twice →
    reservation `EXPIRED`, unit `AVAILABLE` (idempotent).
- Public catalog (fix pass 2026-11-28): suggestions for `galaxy`/`dell` return
  published model/variant/brand names, no serials, missing `q` → 422;
  collections are derived (category `laptops` present with listingCount ≥ 1,
  every entry typed bundle/promotion/category); deals list WELCOME10 with
  `discountedPriceMinor = originalPriceMinor − discountMinor` on every line
  and no lapsed promotion; brand detail `dell` returns the brand + its
  published listings, unknown brand → 404; product detail specs are
  non-empty for the seeded laptop (cpu i5, ram_gb 16), phone (chipset) and
  monitor (size_in 27, refresh_hz 165).
- Content pages list: `GET /content/pages` returns the 6 seeded published
  pages with exactly `{slug, title, updatedAt}` (no body); `/content/pages/about` still 200.
- Price history: PATCHing the cable listing price writes a PriceHistory row;
  `GET /admin/prices?listingId=` returns it with `previousPriceMinor` = old
  price, `priceMinor` = new price, `reason`, `effectiveAt` set.
- Checkout coupon atomicity: WELCOME10 order (phone, 3,200,000 paisa) → 201
  with discount > 0, `usedCount` +1, exactly 1 redemption for that customer;
  a second order by the same customer reusing WELCOME10 (cable ×12, 540,000
  paisa, above the 500,000 min spend) → 409 "per-customer", `usedCount`
  unchanged, still 1 redemption and 1 order for the customer.
- Expiry sweeper: `expirePromotionsAndCoupons()` expires a lapsed ACTIVE
  promotion + coupon past `endsAt`, leaves a live coupon ACTIVE, and returns
  `{promotionsExpired: 0, couponsExpired: 0}` on a second run (idempotent).
  The sweep test lives in the integration suite (not `src/lib/lib.test.ts`)
  because it needs real Postgres, same as the `expireReservations` test.

## Results
Fix-pass full run — 2026-11-28 ~07:28 +06 (`npx vitest run`, backend):
**37/37 passed, 0 failed** — 17 unit (`src/lib/lib.test.ts`) + 20 integration
(`tests/integration.test.ts`), 2 files, ~35s. New tests in this run: +9
(4 public catalog + 1 content pages + 1 price history + 1 coupon atomicity
+ 1 sweeper + 1 specs check folded into the public-catalog block; the specs
assertions are in the "product detail shows seeded specs" test).
- `npx tsc -p tsconfig.json --noEmit` — **0 errors**; `npx tsc -p tsconfig.seed.json --noEmit` — **0 errors** (2026-11-28 ~07:28 +06).
- `pnpm build` — **green** (Prisma generate + tsc emit; `dist/` rebuilt
  2026-11-28 07:31–07:32 +06). NOTE: a VM restart at 07:29 wiped the
  apt-installed PostgreSQL/Redis and the global pnpm (both live outside `~`);
  the build was re-run with the repo-local binaries
  (`./node_modules/.bin/prisma generate && ./node_modules/.bin/tsc -p tsconfig.json`)
  after the restart; see "Environment restore" below for the DB/Redis/pnpm restore.
- `pnpm test` (`vitest run`) — **37/37 passed** (see above).

## Live smoke — fix pass, 2026-11-28 ~07:50 +06 (dev server on port 4000, fresh dev DB)
Server started with `node dist/server.js` (backend `.env`: `DATABASE_URL=
postgresql://secondboot:secondboot_dev_pw@localhost:5432/secondboot`,
`REDIS_URL=redis://localhost:6379`), `/health/ready` 200 in 3s. All 200s
except where noted:
- `GET /catalog/search/suggestions?q=galaxy` → variant "Galaxy A54 · 8GB · 128GB"
  + model "Samsung Galaxy A54"; `?q=dell` → brand Dell + model Latitude 5420;
  no `q` → 422.
- `GET /catalog/collections` → promotion WELCOME10 (listingCount 4) + category
  collections accessories/laptops/monitors/smartphones (listingCount 1 each).
- `GET /catalog/deals` → WELCOME10, 4 listings; verified arithmetic:
  monitor 4,200,000 − 420,000 = 3,780,000; cable 45,000 − 4,500 = 40,500.
- `GET /catalog/brands/dell` → brand Dell + Latitude listing; unknown brand → 404.
- `GET /content/pages` → 6 pages, `{slug, title, updatedAt}` only.
- `GET /catalog/products/dell-latitude-5420-like-new-001` → specs cpu
  "Intel Core i5-1135G7", ram_gb 16, storage_gb 512, display_size_in 14,
  gpu "Intel Iris Xe Graphics"; monitor → size_in 27, resolution
  "2560 x 1440 (QHD)", refresh_hz 165, panel "Nano IPS".
- Server stopped afterwards (port 4000 down, no process left).

## Environment restore — VM restart 2026-11-28 07:29 +06
The restart wiped everything outside `~`: apt-installed PostgreSQL 16 +
Redis and global pnpm were gone; `pnpm: command not found`, DB unreachable
(`P1001`). The runtime's own post-restart apt replay ran `apt-get update`
(PID 5087, ~14 min, partial/ 246M → 280M while progressing) then installed
`postgresql` itself (PID 9954, ~60s). Restore steps actually run:
`apt-get install -y redis-server` → `redis-server --daemonize yes --port 6379`;
`pg_lsclusters` showed 16/main online; created role `secondboot`
(password `secondboot_dev_pw`, CREATEDB) + databases `secondboot` and
`secondboot_test`; `npm install -g pnpm@10` (10.34.9); `pnpm db:migrate`
(both migrations applied on the fresh dev DB) + `pnpm db:seed` (models 4,
variants 4, units 3, listings 4, coupons 1, cmsPages 6); then `pnpm build`
green + `pnpm test` 37/37 re-run (07:49 +06). The dev DB was empty after the
restart (fresh cluster) — no data was recoverable; the test DB is re-seeded
by the suite's `beforeAll` anyway. Lesson for the next restart: apt packages
+ global pnpm do NOT survive; re-run this restore before trusting any
DB-backed check.

Final full run — 2026-11-28 ~07:12 +06 (`npx vitest run`, backend):
**28/28 passed, 0 failed** — 17 unit (`src/lib/lib.test.ts`) + 11 integration
(`tests/integration.test.ts`), 2 files, ~54s. Re-run after the final source
edits (MFA `epochTolerance`, static router registry, per-run-unique test
phones, `data.order.*` response-shape fixes) — green on the first run with
the final code.
- `npx tsc -p tsconfig.json --noEmit` — **0 errors**; `npx tsc -p tsconfig.seed.json --noEmit` — **0 errors** (2026-11-28 ~07:11 +06).
- `pnpm build` (`prisma generate && tsc`) — **green** after the build script
  gained the conditional `PRISMA_SCHEMA_ENGINE_BINARY` export (see below);
  `dist/server.js` boots and serves `/health/live`, `/health/ready`, and real
  catalog data (verified 2026-11-28 07:17 +06).
- Clean-DB migrate — `secondboot_test` dropped/recreated, `pnpm db:migrate` —
  **all migrations applied, 153 tables** (2026-11-28 ~07:16 +06).
- Seed — `npx tsx prisma/seed.ts` standalone (dotenv now loaded by the seed) —
  idempotent; dev counts: users 3, roles 8, permissions 65, categories 10,
  brands 10, conditions 7, listings 3, coupons 1, cmsPages 6 (3 = owner +
  staff seed user + 1 test artefact user; 10 categories incl. 1 archived
  test artefact).
- MFA security fix verified live via curl (2026-11-28 07:13–07:14 +06):
  owner login → 403 `MFA_REQUIRED` (pending session); admin write on the
  pending cookie → 403 `MFA_REQUIRED` (was 201 before the fix); enroll 201 →
  confirm 200 → challenge 200 → admin write 201. Probe artefacts removed
  afterwards (category + MFA factor + recovery codes deleted; secret files
  in /tmp deleted).

## Notes / flakiness guards
- Test DB is `secondboot_test`, migrated + seeded in `beforeAll` (idempotent seed).
- TOTP codes are generated from the enrolled secret in-test (`generateTotp`);
  never assert on a code generated before enrolment (the enrolment consumes it).
- TOTP verification accepts ±1 step (`epochTolerance: 30` in `src/lib/mfa.ts`,
  otplib v13): without it a code generated just before a 30s step boundary
  fails verification milliseconds later — this flaked the MFA challenge test
  once (2026-11-28).
- Rate limits: auth cap is 20/15 min in production but 1000 in `NODE_ENV=test`
  (`src/app.ts`) — the suite makes ~30 auth calls from one IP and 429'd before
  the test relaxation.
- Test phones must be unique per run as well as per customer: the test DB
  persists across runs, and a fixed phone base collided with the previous
  run's users → 409 on re-runs (fixed with a `Date.now()`-derived base in
  `tests/integration.test.ts`).
- `beforeAll` wipes the owner's MFA factor + recovery codes after seeding:
  the seed never resets MFA, so a previous run's enrolled factor (secret
  unknown to the new run) made enrolment 409.
- Prisma DateTime fixtures must write UTC wall time (`(now() AT TIME ZONE 'UTC')`).
- Vitest cannot `require()` extensionless `.ts` router files, so the router
  registry is static imports (`src/routes.ts`) — the old dynamic `require()`
  registry silently skipped every router under Vitest (all API routes 404 in
  tests) while working under tsx.

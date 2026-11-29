# SecondBoot — Production Deploy Runbook

Live: **https://secondboot.byteflyo.shop** (Malaysia VPS 72.60.233.97)
GitHub: **https://github.com/iamShimanto/secondboot** (public, `main`)
Box path: **/var/www/secondboot** — live code ONLY via GitHub push, then `git pull` on the box. Never scp/rsync/tar/direct-edit live code.

## Topology

| Component | Process (PM2) | Port | Notes |
|---|---|---|---|
| Next.js frontend | `secondboot-web` | 3106 | `node node_modules/next/dist/bin/next start -p 3106` |
| Express API | `secondboot-api` | 4001 | `node dist/server.js` |
| BullMQ worker | `secondboot-worker` | — | `node dist/worker.js` |
| PostgreSQL 16 | system service | 5432 | DB `secondboot`, role `secondboot` |
| Redis | system service | 6379 | BullMQ + sessions |

Nginx: `/etc/nginx/sites-enabled/secondboot.byteflyo.shop` — `listen 127.0.0.1:1443 ssl`
behind the :443 stream SNI proxy (NEVER a bare `listen 1443 ssl` — it clashes
with the SNI proxy). `/` → 127.0.0.1:3106, `/api/` + `/health/` → 127.0.0.1:4001.
Cert: Let's Encrypt via certbot webroot (auto-renewal task installed; registered
without an email, so no expiry notices — check `certbot certificates` monthly).
`$bad_bot` map must never match UA `node` (Next SSR fetches its own API with
UA `node`): verify with `curl -A "node" https://secondboot.byteflyo.shop/health/live` → 200.

## Env (values live ONLY in the box env files, chmod 600, never committed)

- `backend/.env` (21 vars): `PORT` + `BACKEND_PORT`=4001, `NODE_ENV=production`,
  `DATABASE_URL`, `REDIS_URL=redis://127.0.0.1:6379`, `APP_URL=https://secondboot.byteflyo.shop`,
  `SESSION_SECRET`, `CSRF_SECRET`, `MFA_ENCRYPTION_KEY`, `INTERNAL_API_TOKEN`,
  `BOOTSTRAP_OWNER_PASSWORD`, `SEED_MODE=minimal`, `STORAGE_ADAPTER=local`,
  `PAYMENT_ADAPTER=sslcommerz` + `SSLCOMMERZ_SANDBOX=true` (no store id/password —
  none exist), `COURIER_ADAPTER=manual`, `EMAIL_ADAPTER=local`, `SMS_ADAPTER=local`.
  Owner login: `owner@secondboot.test` (password in `backend/.env`; MFA enrolled).
- `frontend/.env.local` (3 vars): `API_URL=http://127.0.0.1:4001`,
  `NEXT_PUBLIC_APP_URL=https://secondboot.byteflyo.shop`, `INTERNAL_API_TOKEN` (same value, server-side only).

## Deploy / update (on the box, as root)

```bash
cd /var/www/secondboot
git pull origin main            # verify: git log --oneline -1 matches GitHub HEAD
# pnpm on this box: the `pnpm` shim is corepack and the repo pins
# packageManager pnpm@10.9.4, which is NOT in the corepack cache and cannot
# be fetched (registry 404) — bare `pnpm` fails trying to self-switch.
# Use the globally installed pnpm directly (12.5.1 at deploy time), with the
# version-management switch OFF and --pm-on-fail=ignore on EVERY pnpm call
# (install, migrate, builds). A single missing flag fails that step with
# "No matching version found for pnpm@10.9.4" — see Gotchas, 29 Nov incident.
export npm_config_manage_package_manager_versions=false
PNPM="node /usr/lib/node_modules/pnpm/bin/pnpm.mjs"
$PNPM --pm-on-fail=ignore install --frozen-lockfile
$PNPM --pm-on-fail=ignore --filter @secondboot/backend db:migrate   # prisma migrate deploy, NEVER db push
$PNPM --pm-on-fail=ignore --filter @secondboot/backend build
$PNPM --pm-on-fail=ignore --filter @secondboot/frontend build
# Verify the build actually happened BEFORE restarting — a failed build must
# stop the deploy here. Check the new code is in the built artifacts and the
# build id changed; NEVER put `|| true` in the middle of this chain (see
# Gotchas: it masks a failed migrate/build and PM2 restarts the OLD code).
grep -c settleCodPayment backend/dist/modules/fulfillment/service.js
cat frontend/.next/BUILD_ID
# The built bundle must not call localhost for the API. Rewrite dest must
# read http://127.0.0.1:4001/api/v1/:path* (check
# frontend/.next/routes-manifest.json); prerendered home HTML must contain
# secondboot.byteflyo.shop and no localhost API URL. Dead `?? "http://localhost:4000"`
# fallback literals in server chunks/sourcemaps are inert when env is set.
# NOTE: `grep -c` exits 1 when the count is 0 (the good case) — run it as a
# standalone check, never as `... || true` inside the deploy chain.
grep -c localhost frontend/.next/server/app/index.html
grep -o "127.0.0.1:4001/api/v1/:path\*" frontend/.next/routes-manifest.json
pm2 restart secondboot-api secondboot-web secondboot-worker   # or: pm2 start ecosystem.config.js
pm2 save
pm2 list && curl -s https://secondboot.byteflyo.shop/health/ready
# Smoke-check the new code is serving (not just the old build): pick a
# behaviour the new commit changed (e.g. a formerly-422 endpoint) and curl it.
```

If the egress proxy is flapping (SSH connects fail 6/6 with "proxy closed"),
do NOT keep hammering one long SSH session: launch long work detached with
`nohup ... &` (it survives a dropped session), then poll with short SSH
probes. Write build logs to /tmp files and check the DONE sentinel + exit
codes there. Shell pitfall: `VAR=value /path/to/cmd` sets VAR only for that
command — inside `sh -c "..."`, assign with `export VAR="value";` on its own
statement, or inline the full command path every time.

Seed: production uses `SEED_MODE=minimal` only (owner + roles/permissions +
9 CMS pages + shipping zone/rate + ledger accounts + app settings). It seeds
NO catalogue/listings/orders/customers — the shop starts empty; create listings
through the admin.

## Rollback

```bash
cd /var/www/secondboot
git log --oneline -5            # pick the previous good commit
git checkout <sha>              # or: git reset --hard <sha> (only if the tree is clean)
export npm_config_manage_package_manager_versions=false
PNPM="node /usr/lib/node_modules/pnpm/bin/pnpm.mjs"
$PNPM --pm-on-fail=ignore install --frozen-lockfile
$PNPM --pm-on-fail=ignore --filter @secondboot/backend db:migrate   # migrations are forward-only; a
                                               # rollback needing a schema revert
                                               # needs a new repair migration
$PNPM --pm-on-fail=ignore --filter @secondboot/backend build && $PNPM --pm-on-fail=ignore --filter @secondboot/frontend build
pm2 restart secondboot-api secondboot-web secondboot-worker && pm2 save
```

## Gotchas (learned live, 29 Nov 2026)

- **Worker env import order (fixed upstream):** `backend/src/worker.ts` must import
  `./config/env` FIRST — `lib/prisma` builds its pg Pool from `DATABASE_URL` at
  import time, so importing prisma before dotenv crash-looped the worker under
  PM2. If the worker ever crash-loops with "DATABASE_URL is not set", check
  that import first.
- **Reconcile Decimal→BigInt (fixed upstream):** pg returns `SUM(bigint)` as
  numeric; Prisma raw queries hand it back as Decimal. `runReconciliation`
  coerces via `toBigInt()` in `src/jobs/index.ts`.
- **pnpm on the box:** see the `--pm-on-fail=ignore` note above; the root `build`
  script's nested `pnpm --filter` calls need the flag too — run the two filter
  builds directly.
- **FAILED DEPLOY 29 Nov 2026 ~10:45 UTC (bug-fix commit e648ed1 — the live
  verification caught it, 5/5 checks still failing):** the deploy's
  `db:migrate` step failed with `No matching version found for pnpm@10.9.4`
  because only the `install` step carried `npm_config_manage_package_manager_versions=false`
  + `--pm-on-fail=ignore` — migrate/build had neither, so global pnpm 12.5.1
  tried to self-switch to the pinned 10.9.4 and the registry 404'd. The
  `grep -c localhost ... || true` sitting mid-chain then MASKED the failure
  (`&&`/`||` are left-associative: a false left side + `|| true` = true), so
  PM2 restarted the OLD 605544d build while every step reported success —
  pull ✓, install ✓, PM2 restart ✓, health 200, all meaningless. The box
  served old code for ~40 min until the live re-verification proved it
  (double-q still 422, edit select still DRAFT/READY, overflow still +5px).
  Fixed by re-running migrate + both builds with the env var exported and the
  flag on every pnpm call (all exit 0; new BUILD_ID 6WqbmNeNltujloKUAED9Y),
  then PM2 restart + a double-q curl returning 200. Rules from this: (1) the
  flag + exported env var on EVERY pnpm invocation, no exceptions; (2) never
  `|| true` inside a deploy chain — verify each step's exit code and the
  built-artifact markers before restarting; (3) a deploy is proven only by a
  behaviour the new commit changed (e.g. a formerly-422 endpoint now 200),
  never by health-200 alone. The old-build evidence from that window
  (order SB-20261129-000009, DELIVERED with paymentStatus UNPAID + unit
  DISPATCHED) is left as-is — it proves the old build, not a bug in the fix.
- **Node engines:** root `package.json` engines is `>=22` (box runs Node 26).
- **Prisma schema engine:** `~/.cache/prisma-engines/schema-engine` is cached on
  this VM; backend `build`/`db:migrate`/`test` scripts export
  `PRISMA_SCHEMA_ENGINE_BINARY` when it exists, so the engine is never
  re-downloaded over the flaky egress proxy.
- **Test suite flake (pre-existing):** test files share one test DB and several
  `beforeAll`s migrate+seed in parallel — a run against a freshly-created
  `secondboot_test` can fail on seed-ordering races; re-running the suite with
  the DB already seeded goes green (verified 90/90). Do not "fix" a single
  failed run by editing tests without checking for this race first.
- **Build-time prerender:** building with the API down bakes "catalogue service
  is unavailable" into static HTML; ISR heals within ~60s. Always build with
  the API up, or restart the web app after the API is healthy.
- **First live home fetch** after a deploy may show the prerendered error
  state until ISR revalidates — check again after a minute before calling it a bug.

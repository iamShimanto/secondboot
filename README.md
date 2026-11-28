# SecondBoot

Bangladesh-first, single-vendor, multi-category electronics commerce and operations platform. One repository, one Next.js app, one Express backend, one PostgreSQL database. New / open-box / pre-owned / refurbished / parts-only, with dynamic categories, attributes, variants, conditions, inspection templates and hybrid (serialized + quantity) inventory.

## Quick start (local, this VM)
```bash
cp .env.example .env
# local Postgres 16 must exist: DB secondboot, user secondboot (see docs/DEPLOYMENT.md)
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev        # frontend :3000, backend :4000 (API same-origin /api/v1)
```
Seed owner: `owner@secondboot.test` / set via `BOOTSTRAP_OWNER_PASSWORD` (see `backend/prisma/seed.ts` — change before any shared use).

## Scripts
`pnpm dev | build | lint | typecheck | test | test:integration | test:e2e | db:migrate | db:seed`

## Docs
`docs/MASTER_PLAN.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `API_CONTRACTS.md`, `ROUTES.md`, `DESIGN_SYSTEM.md`, `BUSINESS_RULES.md`, `SECURITY.md`, `IMPLEMENTATION_PLAN.md`, `TESTING.md`, `DEPLOYMENT.md`, `DECISIONS.md`, `PROGRESS.md`, `scope.md`.

## Limitations (honest)
- Payments: local deterministic test adapter + COD work end-to-end. SSLCommerz adapter is implemented for sandbox but **not live-verified** — real store credentials required before claiming live readiness.
- Courier: manual/local adapter only; no live courier API claimed.
- Email/SMS: local adapter (logged + outbox) until provider credentials are supplied.
- No domain registered; no production deploy in this repo run.

# Architectural Decisions (ADRs)

## ADR-001 — One repo / one Next app / one Express API / one Postgres DB
Per spec §0/§2. Storefront, account, admin live in one Next.js App Router app (`/`, `/account/*`, `/admin/*`); API same-origin `/api/v1/*` proxied to Express. No separate apps.

## ADR-002 — Pinned versions (verified 2026-11-28 via npm registry)
Next 16.4.6, React 19.3.1, Node 24 LTS, Express 5.3.0, Prisma 7.10.1, Zod 4.6.7, TypeScript 5.9.3, Redux Toolkit 2.15.0, Vitest 5.1.2, BullMQ 6.7.10, ioredis 6.1.0, argon2 0.45.2, otplib 13.6.0.
Rationale: Prisma 7 (not CLI 8-rc) is the stable line; TS 5.9 avoids the TS 7 native-preview risk.

## ADR-003 — Money
All money integer paisa (BDT minor units), `bigint` in DB where Prisma maps to JS bigint — serialized as string in JSON. Never float money. Deterministic rounding, line totals = sum of lines.

## ADR-004 — Auth
Server-side sessions (DB, token hash = SHA-256 of random 32B), HttpOnly SameSite=Lax cookies, CSRF double-submit for cookie writes, Argon2id, staff TOTP MFA mandatory, recovery codes hashed (SHA-256), step-up for high-risk actions, session revoke on privilege change. One auth system, `purpose` column distinguishes customer/staff sessions.

## ADR-005 — Adapters for unavailable live credentials (spec §1.5, §10)
PAYMENT_ADAPTER=local (deterministic test adapter) + COD; SSLCommerz adapter implemented against sandbox docs but NOT claimed live-verified — needs real store id/password. COURIER_ADAPTER=manual/local; no courier API invented. EMAIL/SMS adapters = local (log + outbox) until creds supplied. Storage = local filesystem adapter in dev, S3/R2 via AWS SDK v3 in prod. These are documented limitations, not mocked success.

## ADR-006 — Inventory / checkout atomicity
Checkout in one Postgres transaction: idempotency key (actor/guest + canonical payload hash), deterministic lock order (listing/unit/balance by id), serialized unit = conditional state transition AVAILABLE→RESERVED, quantity = conditional `UPDATE ... WHERE available >= qty`. No external API inside the transaction. Reservation expiry via worker, race-safe with payment.

## ADR-007 — Dynamic PIM, no category hardcoding
Categories/attributes/conditions/inspection templates are data, not code. Attribute values typed with DB checks; JSONB only for snapshots. Laptops/phones/monitors etc. are seed data only.

## ADR-008 — No tax rate asserted
Tax/VAT is configurable (AppSetting, default 0) pending owner/legal review. Never invent a rate.

## ADR-009 — Local Postgres
Dev DB: local PostgreSQL 16 (`secondboot`/`secondboot_test`, user `secondboot`, host localhost:5432, extensions pg_trgm + pgcrypto). Docker Compose mirrors this for other machines (no Docker on this VM — compose is provided, local services are used here).

## ADR-010 — Design system
Custom CSS Modules + CSS variables only (spec §2/§4). No Tailwind/shadcn/Radix/MUI. Tokens in §4 table. Inter + Noto Sans Bengali fallback.

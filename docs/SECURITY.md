# SecondBoot — Security

## Authentication & sessions
- Server-side sessions only: `Session` table, token = 32 random bytes, stored as
  SHA-256 hash, HttpOnly `SameSite=Lax` cookie `sb_session`. No JWT access tokens.
- Argon2id (memory 19456, time 2, parallelism 1). Passwords ≥8 chars.
- Session rotation on login/elevation; all sessions revoked on password reset and
  on privilege (role) change. Idle/absolute expiry enforced at lookup.
- Staff MFA mandatory: TOTP (otplib), secret AES-256-GCM encrypted at rest
  (key = SHA-256 of `MFA_ENCRYPTION_KEY`), 10 SHA-256-hashed single-use recovery
  codes. Staff login without a verified factor returns `403 MFA_REQUIRED` with a
  10-minute MFA-pending session; `/auth/me` and all staff routes reject pending
  sessions. Step-up for high-risk actions via `/auth/mfa/challenge`.
- Email verification / password reset: single-use hashed tokens, expiring,
  generic responses (no enumeration). Login failures are generic 401s.

## Authorization (RBAC)
- Granular permissions `domain.action` (`backend/src/config/permissions.ts`),
  default deny. `requirePermission()` is enforced in Express on **every** admin
  endpoint, never only by UI visibility. Roles: owner (all), inventory,
  purchasing, technician, fulfillment, finance, support, content.
- Ownership enforced on every customer resource (orders, addresses, wishlist,
  returns, warranty claims, tickets, files). Guest order tracking uses a
  high-entropy token hashed in the DB, not the order number alone.
- Warehouse scoping (`StaffWarehouseScope` + `requireWarehouseScope`); owners
  bypass scoping. Exports/reports respect permission + warehouse scope.
- Privileged mutations and sensitive reads are audit-logged (`AuditLog`,
  diffs redacted: password/secret/token/checksum fields → `[REDACTED]`).

## CSRF / headers / transport
- CSRF double-submit: `sb_csrf` cookie + `X-CSRF-Token` header on all
  cookie-authenticated writes (GET/HEAD/OPTIONS, `/health/*`, and
  signature-checked webhooks exempt; HMAC file URLs exempt). Mounted globally
  in `app.ts` (`csrfVerify`).
- Helmet (incl. CSP), `X-Powered-By` disabled, JSON body limit 1 MB,
  `express-rate-limit` (global 600/15 min; auth 20/15 min; checkout 30/min;
  tracking 60/min). CORS same-origin only (`APP_URL`, credentials).

## Rate limits
- Global limiter: 600 req / 15 min per IP (`backend/src/app.ts`). The limit
  was deliberately NOT raised: it is the abuse control.
- **Server-to-server exemption (Bug H fix, 2026-11-28):** the Next.js
  server fetches the API from the same localhost IP as the browser, so the
  browser and the server shared one budget and home-page server fetches
  429'd under crawl load (see docs/MANUAL_TEST.md "Other findings"). A
  request carrying header `X-Internal-Token` equal to `INTERNAL_API_TOKEN`
  (env, ≥16 chars, `openssl rand -hex 32`; documented in `.env.example`)
  bypasses the **global** limiter only — auth (20/15 min), checkout
  (30/min) and tracking (60/min) limiters still apply to every caller, and
  the token grants no authentication or permission by itself. Comparison is
  constant-time; a missing/wrong token is simply not exempt. When
  `INTERNAL_API_TOKEN` is unset (e.g. a fresh dev checkout) there is no
  bypass at all. Rotate the token like any other secret; the same value
  must be in `backend/.env` and `frontend/.env.local`.
- **Frontend wiring (not done by the backend pass):** `frontend/src/lib/
  server-fetch.ts` `getJson` must send the header on server-side calls:
  `headers: { Accept: "application/json", "X-Internal-Token": process.env.INTERNAL_API_TOKEN ?? "" }`
  (omit the header entirely when the env var is unset). Browser-side calls
  (RTK Query) must NOT send it — the secret must never reach the browser.
- HTTPS in production (terminated at the proxy); secure cookies in production
  (`secure: NODE_ENV === "production"`).

## Input & data protection
- Zod validation on every write; errors are `{error:{code,message,fieldErrors?,requestId}}`
  (400 malformed, 401, 403, 404, 409 conflict/stale state, 422 domain validation,
  429, 503). Never stack traces or SQL in responses.
- Parameterized queries only (Prisma + a few `$executeRaw` conditional updates
  with bound parameters). No string-built SQL.
- CMS/blog/policy HTML sanitized (`sanitize-html`: scripts, `on*` handlers,
  iframes stripped; links forced `rel="noopener noreferrer"`).
- File uploads: allowlist (images/PDF), ≤10 MB, declared size + SHA-256 checksum
  verified on complete, quarantined until accepted, private by default, served
  only via authorized short-lived HMAC URLs. No permanent public URL for private
  documents. Executable content rejected.
- CSV exports escape formula injection (`=,+,-,@` prefixed values quoted).
- Logs are structured JSON with request IDs; no secrets, full phone numbers,
  tokens, or provider payloads are logged (phones masked `+88017***678`).

## Payments & integrations
- Payment adapters: `local` (deterministic test adapter) + COD; `sslcommerz`
  adapter implemented against the sandbox docs (init + validation URLs cited in
  `src/integrations/payments/sslcommerz.ts`) and marked **NOT live-verified** —
  real store credentials required before any live claim. SSLCommerz has no refund
  API: `refund()` throws and refunds go through the audited manual workflow.
- Webhooks: `ProviderEvent` persisted first with unique `eventKey` (dedupe),
  payload hash recorded; amount/currency/status verified against the order
  before any state change; mismatches go to `ReconciliationDiscrepancy`.
  Unsigned courier payloads are not trusted — verified via provider API or
  reconciliation. Courier adapter is manual/local; no courier endpoints invented.
- Secrets live only in env / `IntegrationConfig.secretReference`
  (`env:NAME`); raw secrets are rejected from integration config JSON.
  No secrets in code, logs, fixtures, or committed `.env`.

## Reliability
- `/health/live` (liveness) vs `/health/ready` (DB + Redis ping, 2 s timeouts).
- Graceful shutdown (server + worker drain), bounded queues, outbox with
  `FOR UPDATE SKIP LOCKED` claiming, exponential backoff, dead-letter after
  5 attempts. Worker falls back to an in-process loop if Redis is unreachable
  (mode logged clearly).
- No `any` / production `@ts-ignore` in backend code (strict TS).
- Known limitation (honest): email/SMS adapters are local (log + Notification
  rows) until provider credentials are supplied; verification/reset links are
  emitted as outbox events and need a mailer consumer before they reach users.

## Env-var boolean trap (fixed)
- Never `z.coerce.boolean()`: it parses the string `"false"` as `true`.
  `SSLCOMMERZ_SANDBOX` uses `z.enum(["true","false"]).transform(v => v === "true")`.

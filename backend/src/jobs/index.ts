// Scheduled jobs — every function is idempotent and race-safe: state changes
// use conditional updates (status + expiry predicates) so two workers running
// the same job cannot double-apply it. Each run is recorded in JobExecution.
import type { PrismaClient } from "@prisma/client";
import { prisma } from "../lib/prisma";

type Db = PrismaClient;

async function withJobExecution<T>(db: Db, jobName: string, fn: () => Promise<T>): Promise<T> {
  const execution = await db.jobExecution.create({ data: { jobName, status: "RUNNING" } });
  try {
    const result = await fn();
    await db.jobExecution.update({
      where: { id: execution.id },
      data: { status: "SUCCESS", finishedAt: new Date(), detail: result as never },
    });
    return result;
  } catch (err) {
    await db.jobExecution
      .update({
        where: { id: execution.id },
        data: { status: "FAILED", finishedAt: new Date(), detail: { error: (err as Error).message } },
      })
      .catch(() => undefined);
    throw err;
  }
}

interface ExpiredReservationRow {
  id: string;
  unitId: string | null;
  balanceId: string | null;
  quantity: number;
}

/**
 * Expire ACTIVE reservations past expiresAt and release what they held:
 * serialized units go RESERVED -> AVAILABLE, batch balances get their
 * reserved count back. Runs inside one transaction; re-runs are no-ops
 * because only ACTIVE rows match the claim.
 */
export async function expireReservations(db: Db = prisma): Promise<{ expired: number; unitsReleased: number; balancesReleased: number }> {
  return withJobExecution(db, "expireReservations", async () => {
    return db.$transaction(async (tx) => {
      const expired = await tx.$queryRaw<ExpiredReservationRow[]>`
        UPDATE "StockReservation"
        SET status = 'EXPIRED', "updatedAt" = NOW()
        WHERE status = 'ACTIVE' AND "expiresAt" < NOW()
        RETURNING id, "unitId", "balanceId", quantity`;
      let unitsReleased = 0;
      let balancesReleased = 0;
      for (const row of expired) {
        if (row.unitId) {
          const updated = await tx.$executeRaw`
            UPDATE "InventoryUnit" SET status = 'AVAILABLE', "updatedAt" = NOW(), version = version + 1
            WHERE id = ${row.unitId} AND status = 'RESERVED'`;
          unitsReleased += updated;
        }
        if (row.balanceId) {
          const updated = await tx.$executeRaw`
            UPDATE "InventoryBalance"
            SET reserved = GREATEST(reserved - ${row.quantity}, 0), "updatedAt" = NOW(), version = version + 1
            WHERE id = ${row.balanceId} AND reserved >= ${row.quantity}`;
          balancesReleased += updated;
        }
      }
      return { expired: expired.length, unitsReleased, balancesReleased };
    });
  });
}

/**
 * Drop checkout quotes that expired more than 30 days ago and were never
 * used or converted to an order. Recent expired quotes are left alone —
 * checkout enforces expiresAt at order time, and the row is still useful
 * for support. Idempotent: deleteMany only ever matches already-expired rows.
 */
export async function expireQuotes(db: Db = prisma): Promise<{ deleted: number }> {
  return withJobExecution(db, "expireQuotes", async () => {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const result = await db.checkoutQuote.deleteMany({
      where: { expiresAt: { lt: cutoff }, usedAt: null, orders: { none: {} } },
    });
    return { deleted: result.count };
  });
}

/** Delete expired (unused) verification/reset tokens and used ones older than 30 days. */
export async function expireTokens(db: Db = prisma): Promise<{ deleted: number }> {
  return withJobExecution(db, "expireTokens", async () => {
    const now = new Date();
    const old = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const result = await db.verificationToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: now }, usedAt: null },
          { usedAt: { not: null }, createdAt: { lt: old } },
        ],
      },
    });
    return { deleted: result.count };
  });
}

/**
 * Expire lapsed ACTIVE promotions and coupons past endsAt. Conditional
 * updateMany calls only touch rows still ACTIVE with an end in the past, so
 * concurrent runs are no-ops for already-expired rows. (publishScheduled
 * already expires ACTIVE promotions; this job is the named sweeper and also
 * covers coupons, which publishScheduled does not touch.)
 */
export async function expirePromotionsAndCoupons(db: Db = prisma): Promise<{
  promotionsExpired: number;
  couponsExpired: number;
}> {
  return withJobExecution(db, "expirePromotionsAndCoupons", async () => {
    const now = new Date();
    const [promotions, coupons] = await Promise.all([
      db.promotion.updateMany({
        where: { status: { in: ["ACTIVE", "SCHEDULED"] }, endsAt: { lt: now } },
        data: { status: "EXPIRED" },
      }),
      db.coupon.updateMany({
        where: { status: "ACTIVE", endsAt: { lt: now } },
        data: { status: "EXPIRED" },
      }),
    ]);
    return { promotionsExpired: promotions.count, couponsExpired: coupons.count };
  });
}

/**
 * Publish anything whose scheduled time has arrived. Conditional updateMany
 * calls only touch rows still in the pre-publish status, so concurrent runs
 * cannot publish twice.
 */
export async function publishScheduled(db: Db = prisma): Promise<{
  listings: number;
  bannersStarted: number;
  bannersEnded: number;
  blogPosts: number;
  promotionsStarted: number;
  promotionsEnded: number;
}> {
  return withJobExecution(db, "publishScheduled", async () => {
    const now = new Date();
    const [listings, bannersStarted, bannersEnded, blogPosts, promotionsStarted, promotionsEnded] = await Promise.all([
      db.productListing.updateMany({ where: { status: "READY", publishAt: { lte: now } }, data: { status: "PUBLISHED" } }),
      db.banner.updateMany({ where: { status: "SCHEDULED", startsAt: { lte: now } }, data: { status: "PUBLISHED" } }),
      db.banner.updateMany({ where: { status: "PUBLISHED", endsAt: { lt: now } }, data: { status: "ARCHIVED" } }),
      db.blogPost.updateMany({ where: { status: "SCHEDULED", publishedAt: { lte: now } }, data: { status: "PUBLISHED" } }),
      db.promotion.updateMany({ where: { status: "SCHEDULED", startsAt: { lte: now } }, data: { status: "ACTIVE" } }),
      db.promotion.updateMany({ where: { status: "ACTIVE", endsAt: { lt: now } }, data: { status: "EXPIRED" } }),
    ]);
    return {
      listings: listings.count,
      bannersStarted: bannersStarted.count,
      bannersEnded: bannersEnded.count,
      blogPosts: blogPosts.count,
      promotionsStarted: promotionsStarted.count,
      promotionsEnded: promotionsEnded.count,
    };
  });
}

interface ProviderTotalRow {
  // pg returns SUM(bigint) as numeric, which Prisma's raw-query mapping
  // hands back as a Decimal — NOT a bigint. Convert at the use site.
  total: unknown;
}

interface AttemptMismatchRow {
  merchantRef: string;
  attemptStatus: string;
  paymentStatus: string;
  // Same numeric-mapping caveat as ProviderTotalRow.total.
  amountMinor: unknown;
}

/** Coerce a raw-query numeric (bigint, Decimal, number, string) to bigint. */
function toBigInt(value: unknown): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return BigInt(value);
  return BigInt(String(value));
}

/**
 * Daily reconciliation for the previous UTC day, per payment provider.
 * The local adapter has no external ledger, so its provider total is the
 * system-verified total — discrepancies can only come from attempts whose
 * status disagrees with their payment (e.g. VERIFIED_PAID attempt on a
 * payment that never flipped). Idempotent: a reconciliation row already
 * present for the provider + period is skipped.
 */
export async function runReconciliation(db: Db = prisma): Promise<{ created: number; skipped: number; discrepancies: number }> {
  return withJobExecution(db, "runReconciliation", async () => {
    const now = new Date();
    const periodEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
    const periodStart = new Date(periodEnd.getTime() - 24 * 60 * 60 * 1000);
    let created = 0;
    let skipped = 0;
    let discrepancies = 0;
    for (const provider of ["local", "sslcommerz"] as const) {
      const existing = await db.paymentReconciliation.findFirst({ where: { provider, periodStart } });
      if (existing) {
        skipped += 1;
        continue;
      }
      const totals = await db.$queryRaw<ProviderTotalRow[]>`
        SELECT COALESCE(SUM(p."amountMinor"), 0) AS total
        FROM "Payment" p
        JOIN "PaymentAttempt" a ON a."paymentId" = p.id
        WHERE a.provider = ${provider}
          AND p.status = 'VERIFIED_PAID'
          AND p."createdAt" >= ${periodStart} AND p."createdAt" < ${periodEnd}`;
      const systemTotal = toBigInt(totals[0]?.total ?? 0);
      const mismatches = await db.$queryRaw<AttemptMismatchRow[]>`
        SELECT a."merchantRef" AS "merchantRef", a.status AS "attemptStatus",
               p.status AS "paymentStatus", p."amountMinor" AS "amountMinor"
        FROM "PaymentAttempt" a
        JOIN "Payment" p ON p.id = a."paymentId"
        WHERE a.provider = ${provider}
          AND p."createdAt" >= ${periodStart} AND p."createdAt" < ${periodEnd}
          AND ((a.status = 'VERIFIED_PAID' AND p.status <> 'VERIFIED_PAID')
            OR (a.status <> 'VERIFIED_PAID' AND p.status = 'VERIFIED_PAID'))`;
      const reconciliation = await db.paymentReconciliation.create({
        data: {
          provider,
          periodStart,
          periodEnd,
          // No external provider ledger is available for either adapter, so
          // the provider total is the system-verified total; mismatches are
          // what this job actually hunts for.
          providerTotalMinor: systemTotal,
          systemTotalMinor: systemTotal,
          status: mismatches.length === 0 ? "COMPLETED" : "PENDING",
        },
      });
      for (const m of mismatches) {
        await db.reconciliationDiscrepancy.create({
          data: {
            reconciliationId: reconciliation.id,
            reference: m.merchantRef,
            systemAmountMinor: toBigInt(m.amountMinor),
            note: `Attempt ${m.attemptStatus} disagrees with payment ${m.paymentStatus}`,
          },
        });
      }
      discrepancies += mismatches.length;
      created += 1;
    }
    return { created, skipped, discrepancies };
  });
}

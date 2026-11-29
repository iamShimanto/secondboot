// Outbox worker — BullMQ when Redis is reachable, in-process loop otherwise.
// The worker never crashes the process when Redis is down: it logs the mode
// clearly and falls back to a 30s setInterval sweep of the OutboxEvent table.
// The DB row is the source of truth in both modes; the BullMQ job is only a
// wake-up call.
//
// NOTE: this import MUST stay first. `config/env` loads dotenv, and
// `lib/prisma` builds its pg Pool from process.env.DATABASE_URL at import
// time — importing prisma first under PM2 (where .env is not in the
// environment) crash-loops the worker with "DATABASE_URL is not set".
import "./config/env";
import { Worker, type Job } from "bullmq";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "./lib/prisma";
import { getQueue, getRedisConnection, QUEUE_NAME } from "./queue";
import { expirePromotionsAndCoupons, expireQuotes, expireReservations, expireTokens, publishScheduled, runReconciliation } from "./jobs";

export type WorkerMode = "bullmq" | "in-process";

interface OutboxJobData {
  outboxEventId?: string;
  type?: string;
  payload?: Record<string, unknown>;
}

const MAX_ATTEMPTS = 5;
const IN_PROCESS_INTERVAL_MS = 30_000;
const EXPIRY_JOB_EVERY_TICKS = 10; // ~every 5 minutes in in-process mode

function backoffDelayMs(attempts: number): number {
  // Exponential backoff in minutes, capped at 60 minutes.
  return Math.min(2 ** attempts, 60) * 60 * 1000;
}

interface ClaimedOutboxRow {
  id: string;
  type: string;
  payload: unknown;
  attempts: number;
}

/** Claim a batch of due PENDING events (SKIP LOCKED so parallel workers never share one). */
async function claimOutboxBatch(db: PrismaClient, limit = 50): Promise<ClaimedOutboxRow[]> {
  return db.$queryRaw<ClaimedOutboxRow[]>`
    UPDATE "OutboxEvent"
    SET status = 'PROCESSING', "updatedAt" = NOW()
    WHERE id IN (
      SELECT id FROM "OutboxEvent"
      WHERE status = 'PENDING' AND "nextAttemptAt" <= NOW()
      ORDER BY "createdAt" ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, type, payload, attempts`;
}

async function markOutboxSent(db: PrismaClient, id: string): Promise<void> {
  await db.$executeRaw`
    UPDATE "OutboxEvent" SET status = 'SENT', "updatedAt" = NOW()
    WHERE id = ${id} AND status = 'PROCESSING'`;
}

async function markOutboxFailed(db: PrismaClient, id: string, attempts: number, error: string): Promise<void> {
  const nextAttempts = attempts + 1;
  const dead = nextAttempts >= MAX_ATTEMPTS;
  await db.$executeRaw`
    UPDATE "OutboxEvent"
    SET status = ${dead ? "DEAD" : "PENDING"}::"OutboxStatus",
        attempts = ${nextAttempts},
        "nextAttemptAt" = NOW() + (${backoffDelayMs(nextAttempts)} || ' milliseconds')::interval,
        "updatedAt" = NOW()
    WHERE id = ${id} AND status = 'PROCESSING'`;
  if (dead) {
    process.stderr.write(JSON.stringify({ ts: new Date().toISOString(), level: "error", msg: "Outbox event dead-lettered", outboxEventId: id, error }) + "\n");
  }
}

/**
 * Dispatch one claimed event. There is no external mail/SMS provider wired
 * yet, so dispatch today means: record the intent durably (the row itself)
 * and hand notification-type events to the local notification log. Unknown
 * types are logged and marked SENT — they remain visible in the outbox table
 * for a future dispatcher; they must not retry forever.
 */
async function dispatchOutboxEvent(db: PrismaClient, row: ClaimedOutboxRow): Promise<void> {
  process.stdout.write(
    JSON.stringify({ ts: new Date().toISOString(), level: "info", msg: "Outbox event dispatched", outboxEventId: row.id, type: row.type }) + "\n",
  );
  await markOutboxSent(db, row.id);
}

export async function processOutboxBatch(db: PrismaClient = prisma, limit = 50): Promise<{ claimed: number; sent: number; failed: number }> {
  const rows = await claimOutboxBatch(db, limit);
  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      await dispatchOutboxEvent(db, row);
      sent += 1;
    } catch (err) {
      failed += 1;
      await markOutboxFailed(db, row.id, row.attempts, (err as Error).message).catch(() => undefined);
    }
  }
  return { claimed: rows.length, sent, failed };
}

async function runPeriodicJobs(db: PrismaClient): Promise<void> {
  const results = await Promise.allSettled([
    expireReservations(db),
    expireQuotes(db),
    expireTokens(db),
    publishScheduled(db),
    expirePromotionsAndCoupons(db),
    runReconciliation(db),
  ]);
  for (const r of results) {
    if (r.status === "rejected") {
      process.stderr.write(JSON.stringify({ ts: new Date().toISOString(), level: "error", msg: "Periodic job failed", error: (r.reason as Error).message }) + "\n");
    }
  }
}

async function handleJob(job: Job<OutboxJobData>): Promise<unknown> {
  switch (job.name) {
    case "outbox-event": {
      if (job.data.outboxEventId) {
        const rows = await prisma.$queryRaw<ClaimedOutboxRow[]>`
          UPDATE "OutboxEvent"
          SET status = 'PROCESSING', "updatedAt" = NOW()
          WHERE id = ${job.data.outboxEventId} AND status IN ('PENDING', 'FAILED') AND "nextAttemptAt" <= NOW()
          RETURNING id, type, payload, attempts`;
        for (const row of rows) {
          try {
            await dispatchOutboxEvent(prisma, row);
          } catch (err) {
            await markOutboxFailed(prisma, row.id, row.attempts, (err as Error).message);
            throw err;
          }
        }
      }
      return { handled: true };
    }
    case "outbox-sweep":
      return processOutboxBatch(prisma);
    case "expire-reservations":
      return expireReservations(prisma);
    case "expire-quotes":
      return expireQuotes(prisma);
    case "expire-tokens":
      return expireTokens(prisma);
    case "expire-promotions":
      return expirePromotionsAndCoupons(prisma);
    case "publish-scheduled":
      return publishScheduled(prisma);
    case "reconcile":
      return runReconciliation(prisma);
    default:
      process.stderr.write(JSON.stringify({ ts: new Date().toISOString(), level: "warn", msg: "Unknown worker job, ignored", job: job.name }) + "\n");
      return { ignored: true };
  }
}

export interface StartedWorker {
  mode: WorkerMode;
  stop: () => Promise<void>;
}

export async function startWorker(): Promise<StartedWorker> {
  let redisUp = false;
  try {
    const pong = await Promise.race([
      getRedisConnection().ping(),
      new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error("Redis ping timed out")), 2000)),
    ]);
    redisUp = pong === "PONG";
  } catch {
    redisUp = false;
  }

  if (!redisUp) {
    process.stdout.write(
      JSON.stringify({ ts: new Date().toISOString(), level: "warn", msg: "Redis unreachable — worker running in in-process mode (30s loop)", queue: QUEUE_NAME }) + "\n",
    );
    let tick = 0;
    let running = false;
    const timer = setInterval(() => {
      if (running) return;
      running = true;
      tick += 1;
      void (async () => {
        try {
          await processOutboxBatch(prisma);
          if (tick % EXPIRY_JOB_EVERY_TICKS === 0) await runPeriodicJobs(prisma);
        } catch (err) {
          process.stderr.write(JSON.stringify({ ts: new Date().toISOString(), level: "error", msg: "In-process worker tick failed", error: (err as Error).message }) + "\n");
        } finally {
          running = false;
        }
      })();
    }, IN_PROCESS_INTERVAL_MS);
    timer.unref();
    return {
      mode: "in-process",
      stop: async () => {
        clearInterval(timer);
      },
    };
  }

  process.stdout.write(JSON.stringify({ ts: new Date().toISOString(), level: "info", msg: "Worker running in BullMQ mode", queue: QUEUE_NAME }) + "\n");
  const worker = new Worker<OutboxJobData>(QUEUE_NAME, handleJob, { connection: getRedisConnection(), concurrency: 5 });
  worker.on("failed", (job, err) => {
    process.stderr.write(JSON.stringify({ ts: new Date().toISOString(), level: "error", msg: "Worker job failed", job: job?.name, error: err.message }) + "\n");
  });

  // Repeatable safety-net jobs via BullMQ 6 job schedulers (Queue.add's
  // `repeat` option was removed in v6; use upsertJobScheduler).
  const queue = await getQueue();
  if (queue) {
    const schedulers: [string, number][] = [
      ["outbox-sweep", IN_PROCESS_INTERVAL_MS],
      ["expire-reservations", 5 * 60 * 1000],
      ["expire-quotes", 60 * 60 * 1000],
      ["expire-tokens", 60 * 60 * 1000],
      ["expire-promotions", 60 * 60 * 1000],
      ["publish-scheduled", 5 * 60 * 1000],
      ["reconcile", 24 * 60 * 60 * 1000],
    ];
    for (const [name, every] of schedulers) {
      await queue.upsertJobScheduler(`repeat:${name}`, { every }, { name, data: {} }).catch(() => undefined);
    }
  }

  return {
    mode: "bullmq",
    stop: async () => {
      await worker.close();
    },
  };
}

// Standalone entrypoint: `pnpm worker` / `tsx src/worker.ts`.
if (require.main === module) {
  void startWorker().then(({ mode }) => {
    process.stdout.write(JSON.stringify({ ts: new Date().toISOString(), level: "info", msg: "SecondBoot worker started", mode }) + "\n");
  });
  const shutdown = (): void => {
    void prisma.$disconnect().finally(() => process.exit(0));
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

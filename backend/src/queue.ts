// BullMQ queue + shared Redis connection.
// Redis is optional at runtime: when it is unreachable, getQueue() returns
// null and enqueueOutboxEvent() still persists the OutboxEvent row — the
// worker's in-process loop picks it up. The Redis probe runs once and its
// result is cached for the process lifetime.
import { Queue } from "bullmq";
import Redis from "ioredis";
import { env } from "./config/env";
import { prisma } from "./lib/prisma";

export const QUEUE_NAME = "secondboot";

let redisInstance: Redis | null = null;
let queueInstance: Queue | null = null;
let queueProbe: Promise<Queue | null> | null = null;

export function getRedisConnection(): Redis {
  if (!redisInstance) {
    redisInstance = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      // BullMQ requires this; without it, blocking commands fail.
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
    redisInstance.on("error", () => undefined);
  }
  return redisInstance;
}

async function probeRedis(timeoutMs = 2000): Promise<boolean> {
  const redis = getRedisConnection();
  try {
    const result = await Promise.race([
      redis.ping(),
      new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error("Redis ping timed out")), timeoutMs)),
    ]);
    return result === "PONG";
  } catch {
    return false;
  }
}

/** The shared BullMQ queue, or null when Redis is unavailable (cached probe). */
export async function getQueue(): Promise<Queue | null> {
  if (!queueProbe) {
    queueProbe = (async (): Promise<Queue | null> => {
      const reachable = await probeRedis();
      if (!reachable) return null;
      if (!queueInstance) {
        queueInstance = new Queue(QUEUE_NAME, { connection: getRedisConnection() });
      }
      return queueInstance;
    })();
  }
  return queueProbe;
}

/**
 * Persist an outbox event AND enqueue its BullMQ job (best-effort).
 * When Redis is down only the DB row is written; the worker's in-process
 * loop picks it up, so no event is ever lost because the queue was down.
 */
export async function enqueueOutboxEvent(type: string, payload: Record<string, unknown>): Promise<string> {
  const event = await prisma.outboxEvent.create({ data: { type, payload: payload as never } });
  try {
    const queue = await getQueue();
    if (queue) {
      await queue.add("outbox-event", { outboxEventId: event.id, type, payload }, {
        jobId: `outbox-${event.id}`,
        attempts: 5,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: 100,
        removeOnFail: 100,
      });
    }
  } catch {
    // Best-effort only — the DB row is the source of truth.
  }
  return event.id;
}

/** Close queue/Redis handles (used by graceful shutdown). */
export async function closeQueue(): Promise<void> {
  if (queueInstance) await queueInstance.close().catch(() => undefined);
  if (redisInstance) await redisInstance.quit().catch(() => undefined);
  queueInstance = null;
  redisInstance = null;
  queueProbe = null;
}

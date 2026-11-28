import { prisma } from "../lib/prisma";

const SENSITIVE_KEYS = new Set(["password", "passwordHash", "secret", "token", "tokenHash", "codeHash", "secretEncrypted", "checksum"]);

export function redactDiff(diff: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(diff)) {
    out[k] = SENSITIVE_KEYS.has(k) ? "[REDACTED]" : v;
  }
  return out;
}

export async function auditLog(input: {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  diff?: Record<string, unknown>;
  requestId?: string;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        redactedDiff: input.diff ? (redactDiff(input.diff) as never) : undefined,
        requestId: input.requestId ?? null,
      },
    });
  } catch {
    // Audit failure must not break the business operation; it is logged by the caller path.
  }
}

export async function enqueueOutbox(type: string, payload: Record<string, unknown>): Promise<void> {
  await prisma.outboxEvent.create({ data: { type, payload: payload as never } });
}

// Shared helpers for admin GET list/detail reads (Bug H fix pass).
// Every list here honours ?page=&limit= (see lib/http pagination) and an
// allow-listed ?sort= field: `sort=title` (asc) or `sort=-createdAt` (desc).
// Unknown sort fields fall back to the route's default — never to raw input.
import type { Request } from "express";

export type SortDir = "asc" | "desc";

/** Parse ?sort= into an allow-listed { field, dir }; falls back silently. */
export function parseSort(
  req: Request,
  allowed: readonly string[],
  fallbackField: string,
  fallbackDir: SortDir = "desc",
): { field: string; dir: SortDir } {
  const raw = typeof req.query.sort === "string" ? req.query.sort.trim() : "";
  if (!raw) return { field: fallbackField, dir: fallbackDir };
  const desc = raw.startsWith("-");
  const field = desc ? raw.slice(1) : raw;
  if (!allowed.includes(field)) return { field: fallbackField, dir: fallbackDir };
  return { field, dir: desc ? "desc" : "asc" };
}

/** Build a one-field Prisma orderBy object from a parsed sort. The cast site
 * in each service narrows this to that model's orderBy input type. */
export function sortOrderBy(sort: { field: string; dir: SortDir }): Record<string, SortDir> {
  return { [sort.field]: sort.dir };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when the value is a UUID. Non-UUID ids must 404, never reach Prisma
 * (Prisma throws on a malformed UUID, which surfaced as a 500 — Bug H §2). */
export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

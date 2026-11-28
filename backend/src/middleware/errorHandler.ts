import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../lib/http";

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const requestId = req.requestId ?? "unknown";
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, fieldErrors: err.fieldErrors, requestId } });
    return;
  }
  // Zod errors surface as 422 with fieldErrors, never the raw stack.
  const e = err as { name?: string; issues?: { path: (string | number)[]; message: string }[]; code?: string; status?: number; message?: string };
  if (e?.name === "ZodError" && Array.isArray(e.issues)) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of e.issues) {
      const k = issue.path.join(".") || "body";
      (fieldErrors[k] ??= []).push(issue.message);
    }
    res.status(422).json({ error: { code: "VALIDATION", message: "Validation failed", fieldErrors, requestId } });
    return;
  }
  if (e?.code === "P2002") {
    res.status(409).json({ error: { code: "CONFLICT", message: "A record with the same unique value already exists", requestId } });
    return;
  }
  if (e?.code === "P2025") {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Record not found", requestId } });
    return;
  }
  // Prisma throws PrismaClientValidationError for malformed arguments — most
  // commonly a non-UUID :id (e.g. a UI path that interpolated `$<uuid>`).
  // That is a client error (400), never a 500: the id simply matches nothing.
  // The same bad input can also surface as a known request error P2007
  // ("Invalid input value: invalid input syntax for type uuid").
  if (e?.name === "PrismaClientValidationError" || e?.code === "P2007") {
    res.status(400).json({ error: { code: "VALIDATION", message: "Invalid identifier", requestId } });
    return;
  }
  if (e?.status === 409 && e?.code === "INVALID_TRANSITION") {
    res.status(409).json({ error: { code: "INVALID_TRANSITION", message: e.message, requestId } });
    return;
  }
  // Never leak stack traces or SQL.
  process.stderr.write(JSON.stringify({ ts: new Date().toISOString(), level: "error", requestId, message: (err as Error)?.message ?? "unknown error" }) + "\n");
  res.status(500).json({ error: { code: "INTERNAL", message: "Internal server error", requestId } });
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: { code: "NOT_FOUND", message: `Route not found: ${req.method} ${req.path}`, requestId: req.requestId } });
}

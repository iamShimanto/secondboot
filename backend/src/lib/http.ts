import { createHash, randomBytes } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export class ApiError extends Error {
  status: number;
  code: string;
  fieldErrors?: Record<string, string[]>;
  constructor(status: number, code: string, message: string, fieldErrors?: Record<string, string[]>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}
export const badRequest = (m: string, fe?: Record<string, string[]>) => new ApiError(400, "BAD_REQUEST", m, fe);
export const unauthorized = (m = "Unauthenticated") => new ApiError(401, "UNAUTHORIZED", m);
export const forbidden = (m = "Forbidden") => new ApiError(403, "FORBIDDEN", m);
export const notFound = (m = "Not found") => new ApiError(404, "NOT_FOUND", m);
export const conflict = (m: string) => new ApiError(409, "CONFLICT", m);
export const unprocessable = (m: string) => new ApiError(422, "UNPROCESSABLE", m);

export type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;
export function asyncHandler(fn: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    void fn(req, res, next).catch(next);
  };
}

export function pagination(req: Request): { limit: number; offset: number; cursor?: string } {
  const limit = Math.min(Math.max(Number(req.query.limit ?? 24) || 24, 1), 100);
  const page = Math.max(Number(req.query.page ?? 1) || 1, 1);
  return { limit, offset: (page - 1) * limit, cursor: typeof req.query.cursor === "string" ? req.query.cursor : undefined };
}

export function pageMeta(total: number, limit: number, offset: number) {
  return { total, limit, page: Math.floor(offset / limit) + 1, pages: Math.max(1, Math.ceil(total / limit)) };
}

/** JSON-safe: bigint -> string. Used by the global JSON replacer in app.ts. */
export function bigintReplacer(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? value.toString() : value;
}

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("hex");
}

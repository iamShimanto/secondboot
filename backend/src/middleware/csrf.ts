import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { forbidden } from "../lib/http";

// Double-submit CSRF: token in a non-HttpOnly cookie + X-CSRF-Token header.
// GET/HEAD/OPTIONS and signed webhooks are exempt.
const CSRF_COOKIE = "sb_csrf";

export function csrfIssue(req: Request, res: Response, next: NextFunction): void {
  let token = req.cookies?.[CSRF_COOKIE] as string | undefined;
  if (!token) {
    token = randomBytes(32).toString("hex");
    res.cookie(CSRF_COOKIE, token, {
      httpOnly: false, sameSite: "lax", secure: env.NODE_ENV === "production",
      path: "/", maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }
  req.csrfToken = token;
  next();
}

function expected(token: string): string {
  return createHmac("sha256", env.CSRF_SECRET).update(token).digest("hex");
}

export function csrfVerify(req: Request, _res: Response, next: NextFunction): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (req.path.startsWith("/webhooks/")) return next(); // signature-checked webhooks
  if (req.path.startsWith("/health")) return next();
  if (req.path.includes("/files/") && typeof req.query.token === "string") return next(); // HMAC-signed file URLs
  const cookie = req.cookies?.[CSRF_COOKIE] as string | undefined;
  const header = req.header("x-csrf-token");
  if (!cookie || !header) throw forbidden("CSRF token missing");
  const a = Buffer.from(expected(cookie));
  const b = Buffer.from(createHmac("sha256", env.CSRF_SECRET).update(header).digest("hex"));
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw forbidden("CSRF token invalid");
  next();
}

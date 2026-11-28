import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { forbidden, unauthorized } from "../lib/http";

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      userId?: string;
      sessionId?: string;
      sessionPurpose?: string;
      mfaVerified?: boolean;
      permissions?: string[];
      warehouseIds?: string[];
      csrfToken?: string;
    }
  }
}

export function requestId(req: Request, res: Response, next: NextFunction): void {
  const id = (req.header("x-request-id") as string) || randomUUID();
  req.requestId = id;
  res.setHeader("x-request-id", id);
  next();
}

export function logger(req: Request, res: Response, next: NextFunction): void {
  const started = Date.now();
  res.on("finish", () => {
    // Structured JSON log, no PII / secrets / full phone numbers.
    const line = JSON.stringify({
      ts: new Date().toISOString(), level: "info", requestId: req.requestId,
      method: req.method, path: req.path, status: res.statusCode,
      ms: Date.now() - started, userId: req.userId ?? null,
    });
    process.stdout.write(line + "\n");
  });
  next();
}

const SESSION_COOKIE = "sb_session";
export function sessionCookieName(): string { return SESSION_COOKIE; }

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
    if (!token) return next();
    const { sha256 } = await import("../lib/http");
    const hash = sha256(token);
    const session = await prisma.session.findUnique({
      where: { tokenHash: hash },
      include: { user: { include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } }, staffProfile: { include: { warehouseScopes: true } } } } },
    });
    if (!session || session.revokedAt || session.expiresAt < new Date()) return next();
    if (session.user.status !== "ACTIVE") return next();
    req.userId = session.userId;
    req.sessionId = session.id;
    req.sessionPurpose = session.purpose;
    req.mfaVerified = session.mfaVerified;
    req.permissions = session.user.roles.flatMap((ur) => ur.role.permissions.map((rp) => rp.permission.key));
    req.warehouseIds = session.user.staffProfile?.warehouseScopes.map((s) => s.warehouseId) ?? [];
    // touch lastSeen opportunistically (fire-and-forget, no await)
    void prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
    return next();
  } catch {
    return next();
  }
}

import { ApiError } from "../lib/http";

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.userId) throw unauthorized();
  // Staff sessions must be MFA-verified before ANY business route runs.
  // (An MFA-pending session authorizes only the /auth/mfa/* + logout/session
  // routes, which use requireAuthAllowMfaPending below.)
  if (req.sessionPurpose === "STAFF" && req.mfaVerified === false) {
    throw new ApiError(403, "MFA_REQUIRED", "Multi-factor authentication is required to continue");
  }
  next();
}

/** Like requireAuth, but allows an MFA-pending staff session (MFA flow + logout only). */
export function requireAuthAllowMfaPending(req: Request, _res: Response, next: NextFunction): void {
  if (!req.userId) throw unauthorized();
  next();
}

export function requirePermission(permission: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.userId) throw unauthorized();
    if (req.sessionPurpose === "STAFF" && req.mfaVerified === false) {
      throw new ApiError(403, "MFA_REQUIRED", "Multi-factor authentication is required to continue");
    }
    if (!req.permissions?.includes(permission)) throw forbidden(`Missing permission: ${permission}`);
    next();
  };
}

export function requireStaff(req: Request, _res: Response, next: NextFunction): void {
  if (!req.userId) throw unauthorized();
  if (req.sessionPurpose !== "STAFF") throw forbidden("Staff session required");
  next();
}

export function requireWarehouseScope(req: Request, _res: Response, next: NextFunction): void {
  // Owners (admin.*) bypass warehouse scoping; other staff are scoped when a
  // warehouseId is present in params/body/query.
  if (!req.userId) throw unauthorized();
  if (req.permissions?.includes("admin.read")) return next();
  const wid = (req.params.warehouseId as string) || (req.body as { warehouseId?: string })?.warehouseId || (req.query.warehouseId as string);
  if (wid && req.warehouseIds && req.warehouseIds.length > 0 && !req.warehouseIds.includes(wid)) {
    throw forbidden("Warehouse out of scope");
  }
  next();
}

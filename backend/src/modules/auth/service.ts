// Auth service: password hashing, sessions, email/password-reset tokens, MFA.
// Tokens sent to the user are never stored raw — only their SHA-256 hash is
// persisted (see VerificationToken.tokenHash / Session.tokenHash).
import argon2 from "argon2";
import type { Request, Response } from "express";
import type { Session, SessionPurpose, User } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { ApiError, badRequest, conflict, forbidden, notFound, randomToken, sha256, unauthorized } from "../../lib/http";
import { auditLog } from "../../lib/audit";
import { normalizePhone } from "../../lib/phone";
import { enqueueOutboxEvent } from "../../queue";
import {
  decryptSecret,
  encryptSecret,
  generateMfaSecret,
  generateOtpauthUrl,
  generateRecoveryCodes,
  verifyTotp,
} from "../../lib/mfa";

export const SESSION_COOKIE = "sb_session";
const FULL_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MFA_PENDING_TTL_MS = 10 * 60 * 1000; // 10 minutes
const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

const ARGON_OPTIONS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON_OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

// ---------- Sessions ----------

export interface IssuedSession {
  session: Session;
  token: string;
}

export async function createSessionForUser(
  userId: string,
  purpose: SessionPurpose,
  req: Request,
  opts: { mfaVerified?: boolean; ttlMs?: number } = {},
): Promise<IssuedSession> {
  const token = randomToken(32);
  const ttlMs = opts.ttlMs ?? FULL_SESSION_TTL_MS;
  const session = await prisma.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      purpose,
      expiresAt: new Date(Date.now() + ttlMs),
      ipAddress: req.ip ?? null,
      userAgent: req.header("user-agent") ?? null,
      mfaVerified: opts.mfaVerified ?? false,
    },
  });
  return { session, token };
}

/** Short-lived STAFF session that cannot use protected routes until MFA succeeds. */
export async function createMfaPendingSession(userId: string, req: Request): Promise<IssuedSession> {
  return createSessionForUser(userId, "STAFF", req, { mfaVerified: false, ttlMs: MFA_PENDING_TTL_MS });
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: "lax", path: "/" });
}

export async function revokeSession(sessionId: string): Promise<void> {
  await prisma.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** Revoke every live session for a user — used on password reset / privilege change. */
export async function revokeAllUserSessions(userId: string): Promise<number> {
  const result = await prisma.session.updateMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

// ---------- Public user shape (never includes passwordHash) ----------

export interface PublicUser {
  id: string;
  email: string;
  phone: string | null;
  status: string;
  verifiedAt: Date | null;
  createdAt: Date;
  roles: string[];
  customerProfile: { fullName: string | null } | null;
  staffProfile: { fullName: string | null; employeeCode: string | null; mfaRequired: boolean } | null;
}

export async function getPublicUser(userId: string): Promise<PublicUser> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      roles: { include: { role: true } },
      customerProfile: true,
      staffProfile: true,
    },
  });
  if (!user) throw notFound("User not found");
  return toPublicUser(user);
}

type UserWithRelations = User & {
  roles: { role: { name: string } }[];
  customerProfile: { fullName: string | null } | null;
  staffProfile: { fullName: string | null; employeeCode: string | null; mfaRequired: boolean } | null;
};

export function toPublicUser(user: UserWithRelations): PublicUser {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    status: user.status,
    verifiedAt: user.verifiedAt,
    createdAt: user.createdAt,
    roles: user.roles.map((ur) => ur.role.name),
    customerProfile: user.customerProfile ? { fullName: user.customerProfile.fullName } : null,
    staffProfile: user.staffProfile
      ? {
          fullName: user.staffProfile.fullName,
          employeeCode: user.staffProfile.employeeCode,
          mfaRequired: user.staffProfile.mfaRequired,
        }
      : null,
  };
}

/** A user counts as staff when they hold any role or have a staff profile. */
export function isStaffUser(user: { roles: unknown[]; staffProfile: unknown }): boolean {
  return user.roles.length > 0 || user.staffProfile !== null;
}

// ---------- Registration / email verification ----------

export async function registerUser(input: {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  requestId?: string;
}): Promise<PublicUser> {
  const emailNormalized = input.email.trim().toLowerCase();
  const phoneNormalized = input.phone ? normalizePhone(input.phone) : null;
  if (input.phone && phoneNormalized === null) {
    throw badRequest("Phone number is not a valid Bangladeshi mobile number", { phone: ["Invalid phone number"] });
  }
  const existing = await prisma.user.findUnique({ where: { emailNormalized } });
  if (existing) throw conflict("An account with this email already exists");
  if (phoneNormalized) {
    const byPhone = await prisma.user.findUnique({ where: { phoneNormalized } });
    if (byPhone) throw conflict("An account with this phone number already exists");
  }
  const passwordHash = await hashPassword(input.password);
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email: emailNormalized,
        emailNormalized,
        phone: phoneNormalized,
        phoneNormalized,
        passwordHash,
        customerProfile: { create: { fullName: input.fullName } },
      },
      include: { roles: { include: { role: true } }, customerProfile: true, staffProfile: true },
    });
    return created;
  });
  await issueEmailVerification(user.id, user.email);
  await auditLog({ actorId: user.id, action: "auth.register", entityType: "User", entityId: user.id, requestId: input.requestId });
  return toPublicUser(user);
}

async function issueVerificationToken(userId: string | null, email: string, purpose: string, ttlMs: number): Promise<string> {
  const token = randomToken(32);
  await prisma.verificationToken.create({
    data: {
      userId,
      email,
      tokenHash: sha256(token),
      purpose,
      expiresAt: new Date(Date.now() + ttlMs),
    },
  });
  return token;
}

async function issueEmailVerification(userId: string, email: string): Promise<void> {
  await issueVerificationToken(userId, email, "EMAIL_VERIFY", EMAIL_VERIFY_TTL_MS);
  // Raw token is NOT stored in the outbox payload — the mail worker looks the
  // token up by user/email when sending. Payload carries only routing data.
  await enqueueOutboxEvent("auth.email_verification", { userId, email });
}

export async function verifyEmailToken(token: string): Promise<{ userId: string }> {
  const record = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!record || record.purpose !== "EMAIL_VERIFY" || record.usedAt || record.expiresAt < new Date() || !record.userId) {
    throw badRequest("Verification link is invalid or has expired");
  }
  await prisma.$transaction([
    prisma.verificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    prisma.user.update({ where: { id: record.userId }, data: { verifiedAt: new Date() } }),
  ]);
  return { userId: record.userId };
}

/** Always succeeds from the caller's point of view — no account enumeration. */
export async function resendVerification(email: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { emailNormalized: email.trim().toLowerCase() } });
  if (user && !user.verifiedAt) {
    await issueEmailVerification(user.id, user.email);
  }
}

// ---------- Password reset ----------

/** Always succeeds from the caller's point of view — no account enumeration. */
export async function requestPasswordReset(email: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { emailNormalized: email.trim().toLowerCase() } });
  if (user) {
    await issueVerificationToken(user.id, user.email, "PASSWORD_RESET", PASSWORD_RESET_TTL_MS);
    await enqueueOutboxEvent("auth.password_reset", { userId: user.id, email: user.email });
  }
}

export async function resetPasswordWithToken(token: string, newPassword: string, requestId?: string): Promise<void> {
  const record = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!record || record.purpose !== "PASSWORD_RESET" || record.usedAt || record.expiresAt < new Date() || !record.userId) {
    throw badRequest("Reset link is invalid or has expired");
  }
  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction([
    prisma.verificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
  ]);
  // Privilege change: every existing session is revoked; the user logs in again.
  await revokeAllUserSessions(record.userId);
  await auditLog({ actorId: record.userId, action: "auth.password_reset", entityType: "User", entityId: record.userId, requestId });
}

/** Change password for a signed-in user: verify the current password with
 * argon2, hash the new one, revoke every OTHER session, audit the change.
 * Wrong current password is 401 (same as login), never 404/500. */
export async function changePassword(
  userId: string,
  sessionId: string | undefined,
  input: { currentPassword: string; newPassword: string },
  requestId?: string,
): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, passwordHash: true } });
  if (!user) throw unauthorized();
  if (!(await verifyPassword(user.passwordHash, input.currentPassword))) throw unauthorized("Current password is incorrect");
  const passwordHash = await hashPassword(input.newPassword);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
  // Keep the caller's own session alive; every other device must sign in again.
  await prisma.session.updateMany({
    where: { userId, revokedAt: null, ...(sessionId ? { id: { not: sessionId } } : {}) },
    data: { revokedAt: new Date() },
  });
  await auditLog({ actorId: userId, action: "auth.password_change", entityType: "User", entityId: userId, requestId });
}

// ---------- Login ----------

export interface LoginResult {
  user: PublicUser;
  issued: IssuedSession;
  mfaRequired: boolean;
  /** Human-readable reason, present when mfaRequired is true. */
  mfaDetail?: string;
}

export async function loginUser(input: { email: string; password: string }, req: Request): Promise<LoginResult> {
  const emailNormalized = input.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { emailNormalized },
    include: { roles: { include: { role: true } }, customerProfile: true, staffProfile: true },
  });
  if (!user || !(await verifyPassword(user.passwordHash, input.password))) {
    throw unauthorized("Invalid email or password");
  }
  if (user.status !== "ACTIVE") {
    throw forbidden("This account is not active");
  }
  const staff = isStaffUser(user);
  if (staff) {
    // Staff never get a full session from login alone — they must pass MFA.
    // The pending session lets them call /auth/mfa/*; /auth/me rejects it.
    const issued = await createMfaPendingSession(user.id, req);
    const factor = await prisma.mFAFactor.findFirst({ where: { userId: user.id, verified: true } });
    const detail = factor
      ? "Multi-factor authentication is required to complete sign-in"
      : "Multi-factor authentication is required. Enrol an authenticator app to continue";
    return { user: toPublicUser(user), issued, mfaRequired: true, mfaDetail: detail };
  }
  const issued = await createSessionForUser(user.id, "CUSTOMER", req, { mfaVerified: true });
  return { user: toPublicUser(user), issued, mfaRequired: false };
}

// ---------- MFA ----------

export async function enrollMfa(userId: string, email: string): Promise<{ otpauthUrl: string; secret: string; factorId: string }> {
  const verified = await prisma.mFAFactor.findFirst({ where: { userId, verified: true } });
  if (verified) throw conflict("An authenticator is already enrolled and verified");
  const secret = generateMfaSecret();
  // Replace any previous unverified enrolment so only one pending secret exists.
  await prisma.mFAFactor.deleteMany({ where: { userId, verified: false } });
  const factor = await prisma.mFAFactor.create({
    data: { userId, type: "TOTP", secretEncrypted: encryptSecret(secret), verified: false },
  });
  return { otpauthUrl: generateOtpauthUrl(email, secret), secret, factorId: factor.id };
}

export async function confirmMfa(userId: string, code: string, requestId?: string): Promise<{ recoveryCodes: string[] }> {
  const factor = await prisma.mFAFactor.findFirst({ where: { userId, verified: false }, orderBy: { createdAt: "desc" } });
  if (!factor) throw badRequest("No pending authenticator enrolment found. Enrol first.");
  const secret = decryptSecret(factor.secretEncrypted);
  if (!verifyTotp(secret, code)) {
    throw badRequest("The code is incorrect or has expired. Try the current code from your authenticator app.");
  }
  const codes = generateRecoveryCodes(10);
  await prisma.$transaction([
    prisma.mFAFactor.update({ where: { id: factor.id }, data: { verified: true } }),
    prisma.recoveryCode.deleteMany({ where: { userId } }),
    prisma.recoveryCode.createMany({ data: codes.map((c) => ({ userId, codeHash: sha256(c) })) }),
  ]);
  await auditLog({ actorId: userId, action: "auth.mfa_enrolled", entityType: "MFAFactor", entityId: factor.id, requestId });
  // Plaintext codes are returned exactly once — the caller must show and store them now.
  return { recoveryCodes: codes };
}

export async function markSessionMfaVerified(sessionId: string): Promise<Date> {
  // The staff session is created at login with the 10-minute MFA-pending TTL.
  // Completing the challenge must promote it to the full 30-day session —
  // previously only mfaVerified was flipped, so every staff user was logged
  // out 10 minutes after login even after passing MFA (fixed 2026-11-28,
  // manual crawl: the owner session died mid-crawl and /admin 401'd).
  const expiresAt = new Date(Date.now() + FULL_SESSION_TTL_MS);
  await prisma.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { mfaVerified: true, expiresAt },
  });
  return expiresAt;
}

export async function challengeMfa(userId: string, sessionId: string, code: string, requestId?: string): Promise<{ mfaVerified: true; expiresAt: Date }> {
  const factor = await prisma.mFAFactor.findFirst({ where: { userId, verified: true }, orderBy: { createdAt: "desc" } });
  if (factor) {
    try {
      if (verifyTotp(decryptSecret(factor.secretEncrypted), code)) {
        const expiresAt = await markSessionMfaVerified(sessionId);
        await auditLog({ actorId: userId, action: "auth.mfa_challenge", entityType: "Session", entityId: sessionId, requestId });
        return { mfaVerified: true, expiresAt };
      }
    } catch {
      // Decryption failure falls through to the recovery-code path.
    }
  }
  // Fall back to a recovery code (single use).
  const consumed = await consumeRecoveryCode(userId, code);
  if (!consumed) throw unauthorized("Invalid MFA code or recovery code");
  const expiresAt = await markSessionMfaVerified(sessionId);
  await auditLog({ actorId: userId, action: "auth.mfa_recovery_used", entityType: "Session", entityId: sessionId, requestId });
  return { mfaVerified: true, expiresAt };
}

export async function useRecoveryCode(userId: string, sessionId: string, code: string, requestId?: string): Promise<{ mfaVerified: true; expiresAt: Date }> {
  const consumed = await consumeRecoveryCode(userId, code);
  if (!consumed) throw unauthorized("Invalid or already-used recovery code");
  const expiresAt = await markSessionMfaVerified(sessionId);
  await auditLog({ actorId: userId, action: "auth.mfa_recovery_used", entityType: "Session", entityId: sessionId, requestId });
  return { mfaVerified: true, expiresAt };
}

/** Atomically marks one unused recovery code as used; returns false when none matches. */
async function consumeRecoveryCode(userId: string, code: string): Promise<boolean> {
  const hash = sha256(code.replace(/[\s-]/g, ""));
  const result = await prisma.recoveryCode.updateMany({
    where: { userId, codeHash: hash, usedAt: null },
    data: { usedAt: new Date() },
  });
  return result.count === 1;
}

// ---------- Sessions listing ----------

export interface SessionView {
  id: string;
  purpose: SessionPurpose;
  createdAt: Date;
  expiresAt: Date;
  lastSeenAt: Date;
  ipAddress: string | null;
  userAgent: string | null;
  mfaVerified: boolean;
  revokedAt: Date | null;
  current: boolean;
}

export async function listUserSessions(userId: string, currentSessionId?: string): Promise<SessionView[]> {
  const sessions = await prisma.session.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return sessions.map((s) => ({
    id: s.id,
    purpose: s.purpose,
    createdAt: s.createdAt,
    expiresAt: s.expiresAt,
    lastSeenAt: s.lastSeenAt,
    ipAddress: s.ipAddress,
    userAgent: s.userAgent,
    mfaVerified: s.mfaVerified,
    revokedAt: s.revokedAt,
    current: s.id === currentSessionId,
  }));
}

export async function revokeOwnSession(userId: string, sessionId: string): Promise<void> {
  const session = await prisma.session.findFirst({ where: { id: sessionId, userId } });
  if (!session) throw notFound("Session not found");
  await revokeSession(sessionId);
}

/** Throws 403 MFA_REQUIRED when the current session is an MFA-pending staff session. */
export async function assertSessionFullyVerified(req: Request): Promise<void> {
  if (req.sessionPurpose !== "STAFF" || !req.sessionId) return;
  const session = await prisma.session.findUnique({ where: { id: req.sessionId }, select: { mfaVerified: true } });
  if (session && !session.mfaVerified) {
    throw new ApiError(403, "MFA_REQUIRED", "Multi-factor authentication is required to continue");
  }
}

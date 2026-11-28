import { Router } from "express";
import { ApiError, asyncHandler, badRequest, unauthorized } from "../../lib/http";
import { authenticate, requireAuth, requireAuthAllowMfaPending, requireStaff, sessionCookieName } from "../../middleware/auth";
import { auditLog } from "../../lib/audit";
import {
  challengeMfa,
  changePassword,
  clearSessionCookie,
  confirmMfa,
  enrollMfa,
  getPublicUser,
  assertSessionFullyVerified,
  listUserSessions,
  loginUser,
  registerUser,
  requestPasswordReset,
  resendVerification,
  resetPasswordWithToken,
  revokeAllUserSessions,
  revokeOwnSession,
  revokeSession,
  setSessionCookie,
  useRecoveryCode,
  verifyEmailToken,
} from "./service";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  mfaChallengeSchema,
  mfaConfirmSchema,
  recoveryCodeSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "./schemas";

export const authRouter: Router = Router();

// authenticate() populates req.userId from the session cookie when present.
// It never throws — requireAuth below is what enforces login.
authRouter.use(authenticate);

authRouter.post(
  "/register",
  asyncHandler(async (req, res) => {
    const input = registerSchema.parse(req.body);
    const user = await registerUser({ ...input, requestId: req.requestId });
    res.status(201).json({
      data: { user, message: "Account created. Check your email for a verification link." },
    });
  }),
);

authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const result = await loginUser(input, req);
    setSessionCookie(res, result.issued.token, result.issued.session.expiresAt);
    if (result.mfaRequired) {
      // Staff sign-in stops here: only a short-lived MFA-pending session was
      // created. The 403 carries the machine-readable MFA_REQUIRED code.
      throw new ApiError(403, "MFA_REQUIRED", result.mfaDetail ?? "Multi-factor authentication is required");
    }
    res.status(200).json({ data: { user: result.user, mfaRequired: false } });
  }),
);

authRouter.post(
  "/logout",
  requireAuthAllowMfaPending,
  asyncHandler(async (req, res) => {
    if (req.sessionId) await revokeSession(req.sessionId);
    clearSessionCookie(res);
    res.status(200).json({ data: { loggedOut: true } });
  }),
);

authRouter.get(
  "/me",
  // MFA-pending sessions may read their own profile: staff who have not enrolled
  // MFA yet reach /account/security through this endpoint to enrol (fixed 2026-11-28,
  // manual crawl — previously /me 401'd on pending sessions, so enrolment was
  // unreachable: login 403 -> /mfa challenge needs an enrolled factor -> security
  // page gated on /me). Pending sessions still cannot write or use privileged
  // endpoints; those keep requireAuth + assertSessionFullyVerified.
  requireAuthAllowMfaPending,
  asyncHandler(async (req, res) => {
    const user = await getPublicUser(req.userId as string);
    res.status(200).json({ data: { user } });
  }),
);

authRouter.post(
  "/change-password",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = changePasswordSchema.parse(req.body);
    await changePassword(req.userId as string, req.sessionId, input, req.requestId);
    res.status(200).json({ data: { changed: true, message: "Password changed. Other sessions were revoked." } });
  }),
);

authRouter.post(
  "/verify-email",
  asyncHandler(async (req, res) => {
    const { token } = verifyEmailSchema.parse(req.body);
    await verifyEmailToken(token);
    res.status(200).json({ data: { verified: true } });
  }),
);

authRouter.post(
  "/resend-verification",
  asyncHandler(async (req, res) => {
    const { email } = resendVerificationSchema.parse(req.body);
    await resendVerification(email);
    // Generic response in all cases — never reveal whether the email exists.
    res.status(200).json({ data: { message: "If an unverified account exists for this email, a new verification link was sent." } });
  }),
);

authRouter.post(
  "/forgot-password",
  asyncHandler(async (req, res) => {
    const { email } = forgotPasswordSchema.parse(req.body);
    await requestPasswordReset(email);
    res.status(200).json({ data: { message: "If an account exists for this email, a password reset link was sent." } });
  }),
);

authRouter.post(
  "/reset-password",
  asyncHandler(async (req, res) => {
    const { token, password } = resetPasswordSchema.parse(req.body);
    await resetPasswordWithToken(token, password, req.requestId);
    res.status(200).json({ data: { message: "Password has been reset. Sign in again." } });
  }),
);

// ---------- MFA (staff only; works on an MFA-pending STAFF session) ----------

authRouter.post(
  "/mfa/enroll",
  requireAuthAllowMfaPending,
  requireStaff,
  asyncHandler(async (req, res) => {
    const user = await getPublicUser(req.userId as string);
    const enrolled = await enrollMfa(req.userId as string, user.email);
    res.status(201).json({ data: enrolled });
  }),
);

authRouter.post(
  "/mfa/confirm",
  requireAuthAllowMfaPending,
  requireStaff,
  asyncHandler(async (req, res) => {
    const { code } = mfaConfirmSchema.parse(req.body);
    const result = await confirmMfa(req.userId as string, code, req.requestId);
    res.status(200).json({
      data: {
        ...result,
        message: "Authenticator verified. Save these recovery codes now — they are shown only once.",
      },
    });
  }),
);

authRouter.post(
  "/mfa/challenge",
  requireAuthAllowMfaPending,
  asyncHandler(async (req, res) => {
    const { code } = mfaChallengeSchema.parse(req.body);
    if (!req.sessionId) throw unauthorized();
    const result = await challengeMfa(req.userId as string, req.sessionId, code, req.requestId);
    // Re-issue the session cookie: the pending session's cookie expires in
    // 10 minutes; the challenge just promoted it to 30 days.
    const token = req.cookies?.[sessionCookieName()] as string | undefined;
    if (token && result.expiresAt) setSessionCookie(res, token, result.expiresAt);
    res.status(200).json({ data: result });
  }),
);

authRouter.post(
  "/recovery",
  requireAuthAllowMfaPending,
  asyncHandler(async (req, res) => {
    const { code } = recoveryCodeSchema.parse(req.body);
    if (!req.sessionId) throw unauthorized();
    const result = await useRecoveryCode(req.userId as string, req.sessionId, code, req.requestId);
    const token = req.cookies?.[sessionCookieName()] as string | undefined;
    if (token && result.expiresAt) setSessionCookie(res, token, result.expiresAt);
    res.status(200).json({ data: result });
  }),
);

// ---------- Sessions ----------

authRouter.get(
  "/sessions",
  requireAuthAllowMfaPending,
  asyncHandler(async (req, res) => {
    const sessions = await listUserSessions(req.userId as string, req.sessionId);
    res.status(200).json({ data: sessions });
  }),
);

authRouter.delete(
  "/sessions/:id",
  requireAuthAllowMfaPending,
  asyncHandler(async (req, res) => {
    const id = req.params.id as string;
    if (!id) throw badRequest("Session id is required");
    await revokeOwnSession(req.userId as string, id);
    if (id === req.sessionId) clearSessionCookie(res);
    res.status(200).json({ data: { revoked: true } });
  }),
);

// ---------- Privilege-change session revocation ----------

/** Revoke every session for the current user, including the caller's own. */
authRouter.post(
  "/sessions/revoke-others",
  requireAuthAllowMfaPending,
  asyncHandler(async (req, res) => {
    await revokeAllUserSessions(req.userId as string);
    clearSessionCookie(res);
    await auditLog({ actorId: req.userId, action: "auth.sessions_revoked", entityType: "User", entityId: req.userId, requestId: req.requestId });
    res.status(200).json({ data: { revokedOthers: true, message: "All sessions revoked. Sign in again." } });
  }),
);

export { sessionCookieName };

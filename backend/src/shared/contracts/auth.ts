// Shared auth DTOs for the frontend.
// Mirrors src/modules/auth/schemas.ts — no DB imports, Zod only.

import { z } from "zod";

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email address is required"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  fullName: z.string().trim().min(1, "Full name is required").max(120),
  phone: z.string().trim().optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email address is required"),
  password: z.string().min(1, "Password is required"),
});

export const verifyEmailSchema = z.object({
  token: z.string().min(1, "Verification token is required"),
});

export const resendVerificationSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email address is required"),
});

export const mfaConfirmSchema = z.object({
  code: z.string().trim().min(6, "Enter the 6-digit code from your authenticator app").max(8),
});

export const mfaChallengeSchema = z.object({
  code: z.string().trim().min(6, "Enter a code from your authenticator app or a recovery code").max(32),
});

export const recoveryCodeSchema = z.object({
  code: z.string().trim().min(6, "Enter a recovery code").max(32),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;
export type MfaConfirmInput = z.infer<typeof mfaConfirmSchema>;
export type MfaChallengeInput = z.infer<typeof mfaChallengeSchema>;
export type RecoveryCodeInput = z.infer<typeof recoveryCodeSchema>;

// TOTP MFA helpers — AES-256-GCM secret storage + otplib (v13 functional API).
// The encryption key comes from env MFA_ENCRYPTION_KEY. It only needs to be
// >= 16 chars, so we derive a fixed 32-byte key with SHA-256 instead of
// assuming the raw value is exactly 32 bytes. Stored format (base64):
// iv(12 bytes) || authTag(16 bytes) || ciphertext.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { generateSecret, generateSync, generateURI, verifySync } from "otplib";
import { env } from "../config/env";

const ISSUER = "SecondBoot";

function encryptionKey(): Buffer {
  return createHash("sha256").update(env.MFA_ENCRYPTION_KEY).digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString("base64");
}

export function decryptSecret(stored: string): string {
  const raw = Buffer.from(stored, "base64");
  if (raw.length < 28) throw new Error("Invalid encrypted MFA secret");
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ciphertext = raw.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export function generateMfaSecret(): string {
  return generateSecret();
}

export function generateOtpauthUrl(email: string, secret: string): string {
  return generateURI({ issuer: ISSUER, label: email, secret });
}

export function verifyTotp(secret: string, token: string): boolean {
  const clean = token.replace(/[\s-]/g, "");
  if (!/^\d{6,8}$/.test(clean)) return false;
  try {
    // epochTolerance: 30 accepts the previous/current/next 30s step. Without
    // it a code generated just before a step boundary fails verification a
    // few ms later (and real users' authenticator codes near the boundary
    // get rejected). otplib v13 names this epochTolerance, not window.
    const result = verifySync({ secret, token: clean, epochTolerance: 30 });
    return result.valid;
  } catch {
    return false;
  }
}

/** Current TOTP code for a secret (used only by tests / manual verification). */
export function generateTotp(secret: string): string {
  return generateSync({ secret });
}

/** 10 single-use recovery codes, returned as plaintext (shown to the user once). */
export function generateRecoveryCodes(count = 10): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    codes.push(randomBytes(5).toString("hex").toUpperCase());
  }
  return codes;
}

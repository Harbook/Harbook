import { SignJWT, jwtVerify } from "jose";
import { authenticator } from "otplib";
import QRCode from "qrcode";
import { env } from "@/config/env";
import { siteConfig } from "@/config/site";
import { authRepository } from "@/server/auth/auth.repository";
import { verifyPassword } from "@/server/auth/password.service";
import { generateBackupCodes, hashToken, safeEqual } from "@/lib/crypto";
import { badRequest, conflict, unauthorized } from "@/server/core/errors";

/**
 * TOTP two-factor authentication.
 * Flow: beginSetup → (user scans QR) → enable(code) → backup codes shown once.
 * Login with 2FA returns a short-lived challenge JWT (typ "2fa", 5 minutes);
 * the /auth/two-factor route (next batch) exchanges challenge + code for tokens.
 */

authenticator.options = { window: 1 }; // ±30s clock drift tolerance

const CHALLENGE_AUDIENCE = "up-2fa";
const CHALLENGE_TTL = "5m";

function challengeKey(): Uint8Array {
  return new TextEncoder().encode(env.JWT_ACCESS_SECRET);
}

export async function signTwoFactorChallenge(userId: string, rememberMe: boolean): Promise<string> {
  return new SignJWT({ typ: "2fa", rm: rememberMe })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setIssuer("harbook")
    .setAudience(CHALLENGE_AUDIENCE)
    .setExpirationTime(CHALLENGE_TTL)
    .sign(challengeKey());
}

export async function verifyTwoFactorChallenge(
  token: string,
): Promise<{ userId: string; rememberMe: boolean } | null> {
  try {
    const { payload } = await jwtVerify(token, challengeKey(), {
      issuer: "harbook",
      audience: CHALLENGE_AUDIENCE,
    });
    if (payload.typ !== "2fa" || typeof payload.sub !== "string") return null;
    return { userId: payload.sub, rememberMe: payload.rm === true };
  } catch {
    return null;
  }
}

/** Generate a secret + QR. Secret is stored but 2FA stays disabled until confirmed. */
export async function beginSetup(userId: string): Promise<{
  secret: string;
  otpauthUrl: string;
  qrDataUrl: string;
}> {
  const user = await authRepository.findById(userId);
  if (!user) throw unauthorized();
  if (user.twoFactorEnabled) throw conflict("Two-factor authentication is already enabled");

  const secret = authenticator.generateSecret();
  await authRepository.setTwoFactorSecret(userId, secret);

  const otpauthUrl = authenticator.keyuri(user.email, siteConfig.name, secret);
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 256 });

  return { secret, otpauthUrl, qrDataUrl };
}

/** Confirm the first TOTP code → enable 2FA → return plaintext backup codes ONCE. */
export async function enable(userId: string, code: string): Promise<{ backupCodes: string[] }> {
  const user = await authRepository.findById(userId);
  if (!user) throw unauthorized();
  if (user.twoFactorEnabled) throw conflict("Two-factor authentication is already enabled");
  if (!user.twoFactorSecret) throw badRequest("Start the setup first");

  if (!verifyTotp(user.twoFactorSecret, code)) {
    throw badRequest("Invalid verification code");
  }

  const backupCodes = generateBackupCodes(10);
  await authRepository.setTwoFactorEnabled(userId, true, backupCodes.map(hashToken));
  return { backupCodes };
}

/** Disable 2FA — requires the account password. */
export async function disable(userId: string, password: string): Promise<void> {
  const user = await authRepository.findById(userId);
  if (!user) throw unauthorized();
  if (!user.twoFactorEnabled) return;

  if (!(await verifyPassword(password, user.passwordHash))) {
    throw unauthorized("Invalid password");
  }
  await authRepository.setTwoFactorEnabled(userId, false, null);
}

export function verifyTotp(secret: string, code: string): boolean {
  const normalized = code.replace(/[\s-]/g, "");
  if (!/^\d{6}$/.test(normalized)) return false;
  try {
    return authenticator.verify({ token: normalized, secret });
  } catch {
    return false;
  }
}

/** Consume a one-time backup code (constant-time compare, removed after use). */
export async function verifyBackupCode(userId: string, code: string): Promise<boolean> {
  const user = await authRepository.findById(userId);
  if (!user || !Array.isArray(user.twoFactorBackupCodes)) return false;

  const hashed = hashToken(code.trim().toLowerCase());
  const hashes = user.twoFactorBackupCodes as string[];
  const index = hashes.findIndex((h) => typeof h === "string" && safeEqual(h, hashed));
  if (index === -1) return false;

  const remaining = hashes.filter((_, i) => i !== index);
  await authRepository.updateBackupCodes(userId, remaining);
  return true;
}

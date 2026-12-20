import { SignJWT, jwtVerify } from "jose";
import { authenticator } from "otplib";
import QRCode from "qrcode";
import { env } from "@/config/env";
import { siteConfig } from "@/config/site";
import { authRepository } from "@/server/auth/auth.repository";
import { verifyPassword } from "@/server/auth/password.service";
import { revokeOtherSessions } from "@/server/auth/session.service";
import { generateBackupCodes, generateSecureToken, hashToken, safeEqual } from "@/lib/crypto";
import { badRequest, conflict, unauthorized } from "@/server/core/errors";
import { absoluteUrl } from "@/lib/utils";
import { BACKUP_CODES_COUNT, TWO_FACTOR_CHALLENGE_TTL_SECONDS } from "@/config/constants";

/**
 * TOTP two-factor authentication.
 * Flow: beginSetup → (user scans QR) → enable(code) → backup codes shown once.
 * Login with 2FA returns a SHORT-LIVED, SINGLE-USE challenge JWT; the
 * /auth/two-factor route exchanges challenge + code for tokens.
 */
authenticator.options = { window: 1 }; // ±30s clock drift tolerance

const CHALLENGE_AUDIENCE = "up-2fa";

function challengeKey(): Uint8Array {
  return new TextEncoder().encode(env.JWT_ACCESS_SECRET);
}

/**
 * Issue a single-use 2FA challenge. The jti is persisted so a captured
 * challenge cannot be replayed within its TTL window.
 */
export async function signTwoFactorChallenge(userId: string, rememberMe: boolean): Promise<string> {
  // One outstanding challenge per user — invalidate any previous ones.
  await authRepository.invalidateTokens(userId, "TWO_FACTOR_CHALLENGE");
  const jti = generateSecureToken(16);
  await authRepository.createAuthToken({
    userId,
    purpose: "TWO_FACTOR_CHALLENGE",
    identifier: userId,
    tokenHash: hashToken(jti),
    expiresAt: new Date(Date.now() + TWO_FACTOR_CHALLENGE_TTL_SECONDS * 1000),
  });
  return new SignJWT({ typ: "2fa", rm: rememberMe })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setJti(jti)
    .setIssuedAt()
    .setIssuer("harbook")
    .setAudience(CHALLENGE_AUDIENCE)
    .setExpirationTime(`${TWO_FACTOR_CHALLENGE_TTL_SECONDS}s`)
    .sign(challengeKey());
}

export async function verifyTwoFactorChallenge(
  token: string,
): Promise<{ userId: string; rememberMe: boolean; jti: string } | null> {
  try {
    const { payload } = await jwtVerify(token, challengeKey(), {
      issuer: "harbook",
      audience: CHALLENGE_AUDIENCE,
    });
    if (
      payload.typ !== "2fa" ||
      typeof payload.sub !== "string" ||
      typeof payload.jti !== "string"
    ) {
      return null;
    }
    return { userId: payload.sub, rememberMe: payload.rm === true, jti: payload.jti };
  } catch {
    return null;
  }
}

/** Mark a challenge as used. Returns false when missing/expired/already used. */
export async function consumeTwoFactorChallenge(userId: string, jti: string): Promise<boolean> {
  const record = await authRepository.findAuthToken(hashToken(jti), "TWO_FACTOR_CHALLENGE");
  if (!record || record.userId !== userId || record.consumedAt) return false;
  if (record.expiresAt.getTime() <= Date.now()) return false;
  await authRepository.consumeAuthToken(record.id);
  return true;
}

/**
 * Build a standards-compliant otpauth URL so authenticator apps can identify
 * BOTH the platform and the exact account:
 *   label  = "Harbook:user@example.com"
 *   issuer = "Harbook"
 *   image  = platform logo (rendered by apps that support it: Aegis, 2FAS, ...)
 * This fixes the "all my accounts just say Harbook" confusion for users
 * managing multiple accounts in one authenticator app.
 */
function buildOtpauthUrl(account: string, secret: string): string {
  const issuer = siteConfig.name || "Harbook";
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
    image: absoluteUrl("/logo.svg"),
  });
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?${params.toString()}`;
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
  // Identify the account by its email inside authenticator apps.
  const otpauthUrl = buildOtpauthUrl(user.email, secret);
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 256 });
  return { secret, otpauthUrl, qrDataUrl };
}

/**
 * Confirm the first TOTP code → enable 2FA → return plaintext backup codes ONCE.
 * SECURITY: every pre-existing session (other devices) is revoked so a device
 * that logged in BEFORE 2FA was enabled cannot keep its access.
 */
export async function enable(
  userId: string,
  code: string,
  keepSessionId?: string,
): Promise<{ backupCodes: string[]; revokedSessions: number }> {
  const user = await authRepository.findById(userId);
  if (!user) throw unauthorized();
  if (user.twoFactorEnabled) throw conflict("Two-factor authentication is already enabled");
  if (!user.twoFactorSecret) throw badRequest("Start the setup first");
  if (!verifyTotp(user.twoFactorSecret, code)) {
    throw badRequest("Invalid verification code");
  }
  const backupCodes = generateBackupCodes(BACKUP_CODES_COUNT);
  await authRepository.setTwoFactorEnabled(userId, true, backupCodes.map(hashToken));
  const revokedSessions = await revokeOtherSessions(userId, keepSessionId);
  return { backupCodes, revokedSessions };
}

/**
 * Disable 2FA — requires the account password.
 * Also revokes every other session: lowering security must not leave
 * stale sessions alive on other devices.
 */
export async function disable(
  userId: string,
  password: string,
  keepSessionId?: string,
): Promise<void> {
  const user = await authRepository.findById(userId);
  if (!user) throw unauthorized();
  if (!user.twoFactorEnabled) return;
  if (!(await verifyPassword(password, user.passwordHash))) {
    throw unauthorized("Invalid password");
  }
  await authRepository.setTwoFactorEnabled(userId, false, null);
  await revokeOtherSessions(userId, keepSessionId);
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

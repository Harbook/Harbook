import type { NextResponse } from "next/server";
import { prisma } from "@/server/database/prisma";
import { env } from "@/config/env";
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  TWO_FACTOR_CHALLENGE_COOKIE,
  TWO_FACTOR_CHALLENGE_TTL_SECONDS,
} from "@/config/constants";
import { generateSecureToken, hashToken } from "@/lib/crypto";
import { unauthorized } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";

/**
 * Refresh-token sessions with ROTATION + REUSE DETECTION.
 * - Refresh tokens are opaque random strings; only their HMAC hash is stored.
 * - Every refresh revokes the old session and issues a new token.
 * - Presenting an already-revoked token ⇒ theft assumed ⇒ ALL user sessions revoked.
 */
const logger = createLogger("session-service");

export interface SessionMeta {
  userAgent: string;
  ipAddress: string;
  rememberMe?: boolean;
}

export interface IssuedSession {
  sessionId: string;
  refreshToken: string;
  expiresAt: Date;
}

export async function createSession(userId: string, meta: SessionMeta): Promise<IssuedSession> {
  const refreshToken = generateSecureToken(48);
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_SECONDS * 1000);
  const session = await prisma.session.create({
    data: {
      userId,
      refreshTokenHash: hashToken(refreshToken),
      userAgent: meta.userAgent.slice(0, 500),
      ipAddress: meta.ipAddress.slice(0, 100),
      expiresAt,
    },
    select: { id: true },
  });
  return { sessionId: session.id, refreshToken, expiresAt };
}

/**
 * Rotate a refresh token. Throws UNAUTHORIZED on any failure.
 * Reuse of a revoked token revokes every session of that user.
 */
export async function rotateSession(
  refreshToken: string,
  meta: SessionMeta,
): Promise<IssuedSession & { userId: string }> {
  const tokenHash = hashToken(refreshToken);
  const existing = await prisma.session.findUnique({
    where: { refreshTokenHash: tokenHash },
    select: { id: true, userId: true, revokedAt: true, expiresAt: true },
  });
  if (!existing) throw unauthorized("Invalid refresh token");
  if (existing.revokedAt) {
    logger.warn(
      { userId: existing.userId },
      "Refresh token reuse detected — revoking all sessions",
    );
    await revokeAllUserSessions(existing.userId);
    throw unauthorized("Session revoked");
  }
  if (existing.expiresAt.getTime() <= Date.now()) {
    throw unauthorized("Session expired");
  }
  const issued = await createSession(existing.userId, meta);
  await prisma.session.update({
    where: { id: existing.id },
    data: { revokedAt: new Date(), lastUsedAt: new Date() },
  });
  return { ...issued, userId: existing.userId };
}

export async function revokeByRefreshToken(refreshToken: string): Promise<void> {
  await prisma.session.updateMany({
    where: { refreshTokenHash: hashToken(refreshToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeAllUserSessions(userId: string): Promise<number> {
  const result = await prisma.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

/**
 * Revoke every session except one. Used when 2FA is enabled/disabled so
 * devices authenticated BEFORE the security change cannot survive it.
 */
export async function revokeOtherSessions(userId: string, keepSessionId?: string): Promise<number> {
  const result = await prisma.session.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(keepSessionId ? { id: { not: keepSessionId } } : {}),
    },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

/** Used by the cleanup cron later. */
export async function cleanupExpiredSessions(): Promise<number> {
  const result = await prisma.session.deleteMany({
    where: {
      OR: [
        { expiresAt: { lt: new Date() } },
        { revokedAt: { lt: new Date(Date.now() - 30 * 86_400_000) } },
      ],
    },
  });
  return result.count;
}

// ----------------------------- Cookies -----------------------------

const baseCookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

export function setAuthCookies(
  response: NextResponse,
  tokens: { accessToken: string; refreshToken: string },
  rememberMe = true,
): void {
  response.cookies.set(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...baseCookieOptions,
    maxAge: env.ACCESS_TOKEN_TTL_SECONDS,
  });
  response.cookies.set(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    ...baseCookieOptions,
    // rememberMe=false → browser-session cookie (DB expiry still applies).
    ...(rememberMe ? { maxAge: env.REFRESH_TOKEN_TTL_SECONDS } : {}),
  });
}

export function clearAuthCookies(response: NextResponse): void {
  response.cookies.set(ACCESS_TOKEN_COOKIE, "", { ...baseCookieOptions, maxAge: 0 });
  response.cookies.set(REFRESH_TOKEN_COOKIE, "", { ...baseCookieOptions, maxAge: 0 });
}

/**
 * Carries the signed 2FA challenge for OAuth-initiated logins.
 * HttpOnly so JS can never read it; the /auth/two-factor endpoint reads it
 * server-side when the body does not contain a challengeToken.
 */
export function setTwoFactorChallengeCookie(response: NextResponse, challengeToken: string): void {
  response.cookies.set(TWO_FACTOR_CHALLENGE_COOKIE, challengeToken, {
    ...baseCookieOptions,
    maxAge: TWO_FACTOR_CHALLENGE_TTL_SECONDS,
  });
}

export function clearTwoFactorChallengeCookie(response: NextResponse): void {
  response.cookies.set(TWO_FACTOR_CHALLENGE_COOKIE, "", { ...baseCookieOptions, maxAge: 0 });
}

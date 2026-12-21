import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { badRequest, unauthorized } from "@/server/core/errors";
import { TWO_FACTOR_CHALLENGE_COOKIE } from "@/config/constants";
import { authRepository } from "@/server/auth/auth.repository";
import { toSessionUser } from "@/server/auth/auth.service";
import {
  clearTwoFactorChallengeCookie,
  createSession,
  setAuthCookies,
} from "@/server/auth/session.service";
import { signAccessToken } from "@/server/auth/jwt.service";
import {
  beginSetup,
  consumeTwoFactorChallenge,
  disable,
  enable,
  verifyBackupCode,
  verifyTotp,
  verifyTwoFactorChallenge,
} from "@/server/auth/two-factor.service";
import { requestLoginEmailCode, verifyLoginEmailCode } from "@/server/auth/email-otp.service";
import { createLogger } from "@/server/core/logger";
import type { RoleKey } from "@/config/permissions";
import { env } from "@/config/env";

const logger = createLogger("auth:two-factor");

/**
 * One endpoint, five actions:
 *  { challengeToken?, code }            → complete a 2FA login (no auth required)
 *  { challengeToken?, sendEmailCode }   → email a one-time code instead (no auth)
 *  { action: "setup" }                  → begin TOTP setup (auth required)
 *  { action: "enable", code }           → confirm first code, get backup codes (auth)
 *  { action: "disable", password }      → turn off 2FA (auth)
 *
 * challengeToken may come from the JSON body (password login) or from the
 * httpOnly up_2fa_challenge cookie (OAuth login). This keeps 2FA enforced
 * for OAuth without ever exposing the challenge to client-side JS.
 */
const challengeTokenSchema = z.string().min(20).max(4000).optional();

const schema = z.union([
  z.object({ challengeToken: challengeTokenSchema, code: z.string().min(6).max(20) }),
  z.object({ challengeToken: challengeTokenSchema, sendEmailCode: z.literal(true) }),
  z.object({ action: z.literal("setup") }),
  z.object({ action: z.literal("enable"), code: z.string().min(6).max(20) }),
  z.object({ action: z.literal("disable"), password: z.string().min(1).max(128) }),
]);

export const POST = withApi(
  async (req: NextRequest, ctx) => {
    const input = await parseBody(req, schema);

    // ---- Authenticated management actions ----
    if ("action" in input) {
      if (!ctx.auth) throw unauthorized();
      const userId = ctx.auth.userId;
      if (input.action === "setup") {
        return ok(await beginSetup(userId));
      }
      if (input.action === "enable") {
        // Keep ONLY the session that enabled 2FA; revoke all the others.
        return ok(await enable(userId, input.code, ctx.auth.sessionId));
      }
      await disable(userId, input.password, ctx.auth.sessionId);
      return ok({ disabled: true });
    }

    // ---- Login challenge resolution (body first, then httpOnly cookie) ----
    const cookieToken = req.cookies.get(TWO_FACTOR_CHALLENGE_COOKIE)?.value;
    const challengeToken = input.challengeToken ?? cookieToken;
    if (!challengeToken) throw unauthorized("Missing two-factor challenge");

    const challenge = await verifyTwoFactorChallenge(challengeToken);
    if (!challenge) throw unauthorized("Invalid or expired challenge");

    const user = await authRepository.findById(challenge.userId);
    if (
      !user ||
      user.status === "BANNED" ||
      user.status === "SUSPENDED" ||
      user.status === "DELETED"
    ) {
      throw unauthorized();
    }
    if (!user.twoFactorEnabled || !user.twoFactorSecret) {
      throw badRequest("Two-factor authentication is not enabled");
    }

    // ---- Alternative second factor: email a one-time code ----
    if ("sendEmailCode" in input && input.sendEmailCode) {
      const { maskedEmail } = await requestLoginEmailCode(user);
      return ok({ sent: true, maskedEmail });
    }

    if (!("code" in input)) throw badRequest("Missing verification code");

    // ---- Verify the code: TOTP → backup code → email OTP ----
    let valid = verifyTotp(user.twoFactorSecret, input.code);
    if (!valid) {
      valid = await verifyBackupCode(user.id, input.code);
    }
    if (!valid) {
      const otpOwnerId = await verifyLoginEmailCode(user.email, input.code);
      valid = otpOwnerId === user.id;
    }
    if (!valid) {
      logger.warn({ userId: user.id, ip: ctx.ip }, "Rejected 2FA code attempt");
      throw unauthorized("Invalid verification code");
    }

    // ---- Single-use enforcement (replay protection) ----
    if (!(await consumeTwoFactorChallenge(user.id, challenge.jti))) {
      throw unauthorized("This challenge has already been used");
    }

    await authRepository.touchLastLogin(user.id);
    const session = await createSession(user.id, {
      ipAddress: ctx.ip,
      userAgent: ctx.userAgent,
      rememberMe: challenge.rememberMe,
    });
    const accessToken = await signAccessToken({
      userId: user.id,
      roleKey: user.role.key as RoleKey,
      sessionId: session.sessionId,
    });
    const tokens = {
      accessToken,
      refreshToken: session.refreshToken,
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    };
    const response = ok({ user: toSessionUser(user), tokens });
    setAuthCookies(response, tokens, challenge.rememberMe);
    clearTwoFactorChallengeCookie(response);
    return response;
  },
  { rateLimit: { limit: 10, windowSeconds: 60, name: "auth:two-factor" } },
);

import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { badRequest, unauthorized } from "@/server/core/errors";
import { authRepository } from "@/server/auth/auth.repository";
import { toSessionUser } from "@/server/auth/auth.service";
import { createSession, setAuthCookies } from "@/server/auth/session.service";
import { signAccessToken } from "@/server/auth/jwt.service";
import {
  beginSetup,
  disable,
  enable,
  verifyBackupCode,
  verifyTotp,
  verifyTwoFactorChallenge,
} from "@/server/auth/two-factor.service";
import type { RoleKey } from "@/config/permissions";
import { env } from "@/config/env";

/**
 * One endpoint, four actions:
 *  { challengeToken, code }      → complete a 2FA login (no auth required)
 *  { action: "setup" }           → begin TOTP setup (auth required)
 *  { action: "enable", code }    → confirm first code, get backup codes (auth)
 *  { action: "disable", password } → turn off 2FA (auth)
 */

const schema = z.union([
  z.object({ challengeToken: z.string().min(20).max(2000), code: z.string().min(6).max(20) }),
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
        return ok(await enable(userId, input.code));
      }
      await disable(userId, input.password);
      return ok({ disabled: true });
    }

    // ---- Login challenge completion ----
    const challenge = await verifyTwoFactorChallenge(input.challengeToken);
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

    const valid =
      verifyTotp(user.twoFactorSecret, input.code) || (await verifyBackupCode(user.id, input.code));
    if (!valid) throw unauthorized("Invalid verification code");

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

    // const tokens = {
    //   accessToken,
    //   refreshToken: session.refreshToken,
    //   expiresIn: session.expiresAt.getTime() - Date.now(),
    // };
    const tokens = {
      accessToken,
      refreshToken: session.refreshToken,
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    };
    const response = ok({ user: toSessionUser(user), tokens });
    setAuthCookies(response, tokens, challenge.rememberMe);
    return response;
  },
  { rateLimit: { limit: 10, windowSeconds: 60, name: "auth:two-factor" } },
);

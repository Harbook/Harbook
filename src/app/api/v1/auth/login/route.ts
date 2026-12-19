import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { emailSchema, parseBody, z } from "@/server/core/validation";
import { login } from "@/server/auth/auth.service";
import { setAuthCookies } from "@/server/auth/session.service";
import { isTwoFactorChallenge } from "@/types/auth.types";

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
  rememberMe: z.boolean().optional().default(true),
});

export const POST = withApi(
  async (req: NextRequest, { ip, userAgent }) => {
    const input = await parseBody(req, loginSchema);
    const { result, user } = await login(input, {
      ipAddress: ip,
      userAgent,
      rememberMe: input.rememberMe,
    });

    if (isTwoFactorChallenge(result)) {
      return ok({ twoFactorRequired: true, challengeToken: result.challengeToken });
    }

    const response = ok({ user, tokens: result });
    setAuthCookies(response, result, input.rememberMe);
    return response;
  },
  { rateLimit: { limit: 10, windowSeconds: 60, name: "auth:login" } },
);

import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { emailSchema, parseBody, z } from "@/server/core/validation";
import { resendVerification, verifyEmailToken } from "@/server/auth/email-verification.service";

/**
 * POST { token }        → consume verification link.
 * POST { resend, email } → silently re-send (never reveals account existence).
 */

const verifySchema = z.union([
  z.object({ token: z.string().min(20).max(200) }),
  z.object({ resend: z.literal(true), email: emailSchema }),
]);

export const POST = withApi(
  async (req: NextRequest) => {
    const input = await parseBody(req, verifySchema);

    if ("token" in input) {
      await verifyEmailToken(input.token);
      return ok({ verified: true });
    }

    await resendVerification(input.email);
    return ok({ sent: true });
  },
  { rateLimit: { limit: 10, windowSeconds: 60, name: "auth:verify-email" } },
);

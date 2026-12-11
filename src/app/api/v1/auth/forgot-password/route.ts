import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { emailSchema, parseBody, z } from "@/server/core/validation";
import { requestPasswordReset } from "@/server/auth/password-reset.service";

const schema = z.object({ email: emailSchema });

/** Always 200 — never reveals whether the email exists. */
export const POST = withApi(
  async (req: NextRequest) => {
    const { email } = await parseBody(req, schema);
    await requestPasswordReset(email);
    return ok({ sent: true });
  },
  { rateLimit: { limit: 5, windowSeconds: 60, name: "auth:forgot-password" } },
);

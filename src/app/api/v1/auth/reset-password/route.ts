import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, passwordSchema, z } from "@/server/core/validation";
import { resetPassword } from "@/server/auth/password-reset.service";

const schema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});

/** Resets the password and revokes every session (all devices logged out). */
export const POST = withApi(
  async (req: NextRequest) => {
    const { token, password } = await parseBody(req, schema);
    await resetPassword(token, password);
    return ok({ reset: true });
  },
  { rateLimit: { limit: 10, windowSeconds: 60, name: "auth:reset-password" } },
);

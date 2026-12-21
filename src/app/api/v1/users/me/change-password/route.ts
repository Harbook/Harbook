import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody } from "@/server/core/validation";
import { changeMyPassword } from "@/server/users/user.service";
import { changePasswordSchema } from "@/server/users/user.schema";

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, changePasswordSchema);
    const result = await changeMyPassword(
      auth!.userId,
      {
        currentPassword: input.currentPassword,
        newPassword: input.newPassword,
        revokeOtherSessions: input.revokeOtherSessions ?? false,
      },
      auth!.sessionId,
    );
    return ok(result);
  },
  { auth: true, rateLimit: { limit: 5, windowSeconds: 60, name: "users:change-password" } },
);

import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { deleteMyAccount } from "@/server/users/user.service";
import { clearAuthCookies } from "@/server/auth/session.service";

const schema = z.object({
  password: z.string().min(1).max(128).optional(),
  confirm: z.literal(true),
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema);
    await deleteMyAccount(auth!.userId, input);

    const response = ok({ deleted: true });
    clearAuthCookies(response);
    return response;
  },
  { auth: true, rateLimit: { limit: 3, windowSeconds: 300, name: "users:delete" } },
);

import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody } from "@/server/core/validation";
import { getMyProfile, updateMyProfile } from "@/server/users/user.service";
import { updateProfileSchema } from "@/server/users/user.schema";

export const GET = withApi(
  async (_req: NextRequest, { auth }) => ok({ user: await getMyProfile(auth!.userId) }),
  { auth: true },
);

export const PATCH = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, updateProfileSchema);
    return ok({ user: await updateMyProfile(auth!.userId, input) });
  },
  { auth: true, rateLimit: { limit: 20, windowSeconds: 60, name: "users:me:update" } },
);

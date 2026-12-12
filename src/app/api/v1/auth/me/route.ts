import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { getSessionUser } from "@/server/auth/auth.service";

export const GET = withApi(
  async (_req: NextRequest, { auth }) => {
    const user = await getSessionUser(auth!.userId);
    return ok({ user });
  },
  { auth: true },
);

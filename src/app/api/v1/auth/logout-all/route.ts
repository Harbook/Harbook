import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { logoutAll } from "@/server/auth/auth.service";
import { clearAuthCookies } from "@/server/auth/session.service";

export const POST = withApi(
  async (_req: NextRequest, { auth }) => {
    const revoked = await logoutAll(auth!.userId);
    const response = ok({ revokedSessions: revoked });
    clearAuthCookies(response);
    return response;
  },
  { auth: true, rateLimit: { limit: 5, windowSeconds: 60, name: "auth:logout-all" } },
);

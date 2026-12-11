import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { REFRESH_TOKEN_COOKIE } from "@/config/constants";
import { logout } from "@/server/auth/auth.service";
import { clearAuthCookies } from "@/server/auth/session.service";

/** Client sends POST with a JSON body ({} is fine) — CSRF guard requires JSON. */
export const POST = withApi(async (req: NextRequest) => {
  await logout(req.cookies.get(REFRESH_TOKEN_COOKIE)?.value);
  const response = ok({ loggedOut: true });
  clearAuthCookies(response);
  return response;
});

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { REFRESH_TOKEN_COOKIE } from "@/config/constants";
import { routing } from "@/i18n/routing";
import { refreshSession } from "@/server/auth/auth.service";
import { clearAuthCookies, setAuthCookies } from "@/server/auth/session.service";
import { unauthorized } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("auth-refresh");

/**
 * POST → JSON API (cookie or body token) → rotated TokenPair.
 * GET  → middleware bounce: rotate, then redirect back to the original page.
 *        On failure → clear cookies and redirect to localized /login.
 */

export const POST = withApi(
  async (req: NextRequest, { ip, userAgent }) => {
    let token = req.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

    if (!token && req.headers.get("content-type")?.includes("application/json")) {
      try {
        const body = (await req.json()) as { refreshToken?: string };
        if (typeof body.refreshToken === "string") token = body.refreshToken;
      } catch {
        // fall through to unauthorized
      }
    }
    if (!token) throw unauthorized("No refresh token");

    const { tokens } = await refreshSession(token, { ipAddress: ip, userAgent });
    const response = ok({ tokens });
    setAuthCookies(response, tokens, true);
    return response;
  },
  { rateLimit: { limit: 30, windowSeconds: 60, name: "auth:refresh" } },
);

function safeRedirectTarget(value: string | null): string {
  // Only local, non-API paths; block protocol-relative URLs (//evil.com).
  if (value && /^\/(?!\/)/.test(value) && !value.startsWith("/api")) return value;
  return `/${routing.defaultLocale}/dashboard`;
}

function loginPathFor(target: string): string {
  const match = target.match(new RegExp(`^/(${routing.locales.join("|")})(?=/|$)`));
  return `/${match?.[1] ?? routing.defaultLocale}/login`;
}

export async function GET(req: NextRequest): Promise<Response> {
  const target = safeRedirectTarget(req.nextUrl.searchParams.get("redirect"));
  const token = req.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

  if (!token) {
    const response = NextResponse.redirect(new URL(loginPathFor(target), req.url));
    clearAuthCookies(response);
    return response;
  }

  try {
    const { tokens } = await refreshSession(token, {
      ipAddress: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown",
      userAgent: req.headers.get("user-agent") ?? "unknown",
    });
    const response = NextResponse.redirect(new URL(target, req.url));
    setAuthCookies(response, tokens, true);
    return response;
  } catch (error) {
    logger.debug({ err: error }, "GET refresh failed — redirecting to login");
    const response = NextResponse.redirect(new URL(loginPathFor(target), req.url));
    clearAuthCookies(response);
    return response;
  }
}

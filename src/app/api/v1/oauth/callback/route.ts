import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { routing } from "@/i18n/routing";
import { isAppError } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { setAuthCookies } from "@/server/auth/session.service";
import {
  OAUTH_STATE_COOKIE,
  completeOAuthLogin,
  exchangeCodeForProfile,
  findOrCreateOAuthUser,
  normalizeOAuthNext,
  parseOAuthState,
} from "@/server/auth/oauth.service";

const logger = createLogger("oauth-callback");

/** Shared Google/GitHub callback. Provider is resolved from the state cookie. */
export async function GET(req: NextRequest): Promise<Response> {
  const parsed = parseOAuthState(req.cookies.get(OAUTH_STATE_COOKIE)?.value);
  const locale = parsed?.locale ?? routing.defaultLocale;

  const fail = (code: string): Response => {
    const url = new URL(`/${locale}/login`, req.url);
    url.searchParams.set("error", code);
    const response = NextResponse.redirect(url);
    response.cookies.set(OAUTH_STATE_COOKIE, "", { path: "/", maxAge: 0 });
    return response;
  };

  if (req.nextUrl.searchParams.get("error")) return fail("oauth_denied");

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  if (!code || !state || !parsed || !safeEqual(state, parsed.state)) return fail("oauth");

  try {
    const profile = await exchangeCodeForProfile(parsed.provider, code);
    const user = await findOrCreateOAuthUser(profile, parsed.locale);
    const { tokens } = await completeOAuthLogin(user, {
      ipAddress: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown",
      userAgent: req.headers.get("user-agent") ?? "unknown",
    });

    const target = `/${parsed.locale}${normalizeOAuthNext(parsed.next)}`;
    const response = NextResponse.redirect(new URL(target, req.url));
    setAuthCookies(response, tokens, true);
    response.cookies.set(OAUTH_STATE_COOKIE, "", { path: "/", maxAge: 0 });
    return response;
  } catch (error) {
    logger.warn({ err: error, provider: parsed.provider }, "OAuth callback failed");
    return fail(isAppError(error) && error.code === "CONFLICT" ? "oauth_email" : "oauth");
  }
}

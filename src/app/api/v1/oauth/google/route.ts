import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { generateSecureToken } from "@/lib/crypto";
import {
  OAUTH_STATE_COOKIE,
  buildAuthorizeUrl,
  getOAuthLocale,
  isProviderConfigured,
  normalizeOAuthNext,
  oauthCookieOptions,
} from "@/server/auth/oauth.service";

/** Initiates Google OAuth: sets a binding state cookie, then redirects. */
export async function GET(req: NextRequest): Promise<Response> {
  const locale = getOAuthLocale(req);
  const next = normalizeOAuthNext(req.nextUrl.searchParams.get("next"));

  if (!isProviderConfigured("google")) {
    const url = new URL(`/${locale}/login`, req.url);
    url.searchParams.set("error", "oauth_config");
    return NextResponse.redirect(url);
  }

  const state = generateSecureToken(24);
  const response = NextResponse.redirect(buildAuthorizeUrl("google", state));
  response.cookies.set(
    OAUTH_STATE_COOKIE,
    JSON.stringify({ state, provider: "google", next, locale }),
    oauthCookieOptions(),
  );
  return response;
}

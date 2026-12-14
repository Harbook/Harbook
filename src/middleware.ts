import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import createIntlMiddleware from "next-intl/middleware";
import { jwtVerify } from "jose";
import { routing } from "@/i18n/routing";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/config/constants";

/**
 * Edge middleware — deliberately dependency-free.
 *
 * IMPORTANT: never import from "@/server/*" here. Those modules pull in
 * Prisma, pino and the whole service layer, which explodes the Edge bundle
 * (thousands of modules, minutes of compile time).
 *
 * Responsibilities:
 *  1. Locale routing with automatic browser-language detection.
 *  2. Coarse auth gating using a local jose verification (no DB, no services).
 *  3. Bounce expired-access + valid-refresh through the refresh endpoint.
 *
 * Fine-grained, DB-backed permission checks happen in `withApi` (Node runtime).
 */

const intlMiddleware = createIntlMiddleware(routing);

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/editor",
  "/publish",
  "/chapters",
  "/library",
  "/messages",
  "/profile",
  "/wallet",
  "/earnings",
  "/analytics",
  "/subscriptions",
  "/settings",
  "/admin",
] as const;

const ADMIN_ROLES = new Set(["ADMIN", "MODERATOR"]);
const GUEST_ONLY_PAGES = new Set(["/login", "/register"]);

const localePattern = new RegExp(`^/(${routing.locales.join("|")})(?=/|$)`);

// Encode the secret once per cold start.
const accessSecret = process.env.JWT_ACCESS_SECRET;
const accessKey = accessSecret ? new TextEncoder().encode(accessSecret) : null;

interface EdgeSession {
  userId: string;
  role: string;
}

/** Verify the access JWT locally — no imports from the server layer. */
async function readSession(token: string | undefined): Promise<EdgeSession | null> {
  if (!token || !accessKey) return null;
  try {
    const { payload } = await jwtVerify(token, accessKey, { algorithms: ["HS256"] });
    if (payload.typ !== "access") return null;
    const userId = typeof payload.sub === "string" ? payload.sub : null;
    if (!userId) return null;
    return { userId, role: typeof payload.role === "string" ? payload.role : "READER" };
  } catch {
    return null;
  }
}

function stripLocale(pathname: string): string {
  return pathname.replace(localePattern, "") || "/";
}

function getLocale(pathname: string): string {
  const match = pathname.match(localePattern);
  return match?.[1] ?? routing.defaultLocale;
}

function isProtected(bare: string): boolean {
  return PROTECTED_PREFIXES.some((p) => bare === p || bare.startsWith(`${p}/`));
}

export default async function middleware(req: NextRequest): Promise<NextResponse> {
  const { pathname, search } = req.nextUrl;
  const locale = getLocale(pathname);
  const bare = stripLocale(pathname);

  const session = await readSession(req.cookies.get(ACCESS_TOKEN_COOKIE)?.value);

  // Logged-in users shouldn't see login/register.
  if (session && GUEST_ONLY_PAGES.has(bare)) {
    return NextResponse.redirect(new URL(`/${locale}/dashboard`, req.url));
  }

  // CHANGE (social-home): signed-in users land on the social timeline instead
  // of the marketing page. Guests keep the marketing landing page.
  if (session && bare === "/") {
    const cookieLocale = req.cookies.get("NEXT_LOCALE")?.value;
    const homeLocale = localePattern.test(pathname)
      ? locale
      : cookieLocale && (routing.locales as readonly string[]).includes(cookieLocale)
        ? cookieLocale
        : routing.defaultLocale;
    return NextResponse.redirect(new URL(`/${homeLocale}/posts`, req.url));
  }

  if (isProtected(bare)) {
    if (!session) {
      const target = `${pathname}${search}`;
      if (req.cookies.get(REFRESH_TOKEN_COOKIE)?.value) {
        const refreshUrl = new URL("/api/v1/auth/refresh", req.url);
        refreshUrl.searchParams.set("redirect", target);
        return NextResponse.redirect(refreshUrl);
      }
      const loginUrl = new URL(`/${locale}/login`, req.url);
      loginUrl.searchParams.set("next", target);
      return NextResponse.redirect(loginUrl);
    }

    if (bare.startsWith("/admin") && !ADMIN_ROLES.has(session.role)) {
      return NextResponse.redirect(new URL(`/${locale}/dashboard?denied=1`, req.url));
    }
  }

  // next-intl handles: cookie → Accept-Language → defaultLocale, then redirects.
  return intlMiddleware(req) as NextResponse;
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|sentry-tunnel|monitoring|.*\\..*).*)"],
};

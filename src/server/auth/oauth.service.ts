import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import slugify from "slugify";
import { customAlphabet } from "nanoid";
import { prisma } from "@/server/database/prisma";
import { env } from "@/config/env";
import { routing } from "@/i18n/routing";
import { LOCALE_COOKIE } from "@/config/constants";
import { absoluteUrl } from "@/lib/utils";
import { authRepository, type AuthUser } from "@/server/auth/auth.repository";
import { createSession, type SessionMeta } from "@/server/auth/session.service";
import { signAccessToken } from "@/server/auth/jwt.service";
import { toSessionUser } from "@/server/auth/auth.service";
import { conflict, forbidden, serviceUnavailable, unauthorized } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import type { RoleKey } from "@/config/permissions";
import type { SessionUser, TokenPair } from "@/types/auth.types";
import { signTwoFactorChallenge } from "@/server/auth/two-factor.service";

/**
 * OAuth (Google + GitHub + GitLab + Bitbucket + Salesforce) — confidential-client code flow with a state cookie.
 * Auto-linking an existing account ONLY happens when the provider reports a
 * verified email; otherwise the user must log in with their password first.
 * External avatar URLs are stored as-is (Avatar UI renders them with <img>).
 */

const logger = createLogger("oauth-service");

export type OAuthProvider = "google" | "github" | "gitlab" | "bitbucket" | "salesforce";

export const OAUTH_STATE_COOKIE = "up_oauth_state";

const suffix = customAlphabet("abcdefghijklmnopqrstuvwxyz0123456789", 4);
const FETCH_TIMEOUT = 15_000;

export interface OAuthState {
  state: string;
  provider: OAuthProvider;
  next: string;
  locale: string;
}

interface NormalizedProfile {
  provider: OAuthProvider;
  providerAccountId: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  avatarUrl: string | null;
  usernameHint: string;
}

export function isProviderConfigured(provider: OAuthProvider): boolean {
  switch (provider) {
    case "google":
      return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
    case "github":
      return Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET);
    case "gitlab":
      return Boolean(env.GITLAB_CLIENT_ID && env.GITLAB_CLIENT_SECRET);
    case "bitbucket":
      return Boolean(env.BITBUCKET_CLIENT_ID && env.BITBUCKET_CLIENT_SECRET);
    case "salesforce":
      return Boolean(env.SALESFORCE_CLIENT_ID && env.SALESFORCE_CLIENT_SECRET);
    default:
      return false;
  }
}

export function oauthCookieOptions() {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 600,
  };
}

export function getOAuthLocale(req: NextRequest): string {
  const candidate =
    req.nextUrl.searchParams.get("locale") ??
    req.cookies.get(LOCALE_COOKIE)?.value ??
    routing.defaultLocale;
  return (routing.locales as readonly string[]).includes(candidate)
    ? candidate
    : routing.defaultLocale;
}

/** Local-only, locale-stripped redirect target. */
export function normalizeOAuthNext(value: string | null | undefined): string {
  if (!value) return "/dashboard";
  const stripped = value.replace(new RegExp(`^/(${routing.locales.join("|")})(?=/|$)`), "") || "/";
  if (!/^\/(?!\/)/.test(stripped) || stripped.startsWith("/api")) return "/dashboard";
  return stripped;
}

export function parseOAuthState(raw: string | undefined): OAuthState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as OAuthState;
    if (
      typeof parsed.state !== "string" ||
      !["google", "github", "gitlab", "bitbucket", "salesforce"].includes(parsed.provider) ||
      typeof parsed.next !== "string" ||
      !(routing.locales as readonly string[]).includes(parsed.locale)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function redirectUri(): string {
  return absoluteUrl("/api/v1/oauth/callback");
}

export function buildAuthorizeUrl(provider: OAuthProvider, state: string): string {
  if (!isProviderConfigured(provider)) throw serviceUnavailable("OAuth provider is not configured");

  if (provider === "google") {
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", env.GOOGLE_CLIENT_ID!);
    url.searchParams.set("redirect_uri", redirectUri());
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", state);
    url.searchParams.set("access_type", "online");
    url.searchParams.set("prompt", "select_account");
    return url.toString();
  }

  if (provider === "gitlab") {
    const url = new URL("https://gitlab.com/oauth/authorize");
    url.searchParams.set("client_id", env.GITLAB_CLIENT_ID!);
    url.searchParams.set("redirect_uri", redirectUri());
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "read_user");
    url.searchParams.set("state", state);
    return url.toString();
  }

  if (provider === "bitbucket") {
    const url = new URL("https://bitbucket.org/site/oauth2/authorize");
    url.searchParams.set("client_id", env.BITBUCKET_CLIENT_ID!);
    url.searchParams.set("redirect_uri", redirectUri());
    url.searchParams.set("response_type", "code");
    url.searchParams.set("state", state);
    return url.toString();
  }

  if (provider === "salesforce") {
    const instanceUrl = env.SALESFORCE_INSTANCE_URL || "https://login.salesforce.com";
    const url = new URL(`${instanceUrl}/services/oauth2/authorize`);
    url.searchParams.set("client_id", env.SALESFORCE_CLIENT_ID!);
    url.searchParams.set("redirect_uri", redirectUri());
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", state);
    return url.toString();
  }

  // github
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", env.GITHUB_CLIENT_ID!);
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("scope", "read:user user:email");
  url.searchParams.set("state", state);
  return url.toString();
}

async function exchangeCode(provider: OAuthProvider, code: string): Promise<string> {
  const body = new URLSearchParams({
    code,
    redirect_uri: redirectUri(),
    grant_type: "authorization_code",
  });

  let url: string;
  if (provider === "google") {
    url = "https://oauth2.googleapis.com/token";
    body.set("client_id", env.GOOGLE_CLIENT_ID!);
    body.set("client_secret", env.GOOGLE_CLIENT_SECRET!);
  } else if (provider === "github") {
    url = "https://github.com/login/oauth/access_token";
    body.set("client_id", env.GITHUB_CLIENT_ID!);
    body.set("client_secret", env.GITHUB_CLIENT_SECRET!);
  } else if (provider === "gitlab") {
    url = "https://gitlab.com/oauth/token";
    body.set("client_id", env.GITLAB_CLIENT_ID!);
    body.set("client_secret", env.GITLAB_CLIENT_SECRET!);
  } else if (provider === "bitbucket") {
    url = "https://bitbucket.org/site/oauth2/access_token";
    body.set("client_id", env.BITBUCKET_CLIENT_ID!);
    body.set("client_secret", env.BITBUCKET_CLIENT_SECRET!);
  } else {
    // salesforce
    const instanceUrl = env.SALESFORCE_INSTANCE_URL || "https://login.salesforce.com";
    url = `${instanceUrl}/services/oauth2/token`;
    body.set("client_id", env.SALESFORCE_CLIENT_ID!);
    body.set("client_secret", env.SALESFORCE_CLIENT_SECRET!);
  }

  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body,
    signal: AbortSignal.timeout(FETCH_TIMEOUT),
  });
  const data = (await res.json().catch(() => null)) as {
    access_token?: string;
    error?: string;
  } | null;
  if (!res.ok || !data?.access_token) {
    logger.warn({ provider, status: res.status, error: data?.error }, "OAuth code exchange failed");
    throw serviceUnavailable("OAuth provider rejected the code");
  }
  return data.access_token;
}

async function fetchProfile(
  provider: OAuthProvider,
  accessToken: string,
): Promise<NormalizedProfile> {
  const headers = { authorization: `Bearer ${accessToken}`, accept: "application/json" };

  if (provider === "google") {
    const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers,
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
    });
    if (!res.ok) throw serviceUnavailable("Failed to fetch Google profile");
    const p = (await res.json()) as {
      sub: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };
    if (!p.email) throw conflict("Google account has no email");
    return {
      provider,
      providerAccountId: p.sub,
      email: p.email.trim().toLowerCase(),
      emailVerified: p.email_verified === true,
      name: p.name ?? null,
      avatarUrl: p.picture ?? null,
      usernameHint: p.email.split("@")[0]!,
    };
  }

  if (provider === "gitlab") {
    const res = await fetch("https://gitlab.com/api/v4/user", {
      headers: { ...headers, "user-agent": "harbook" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
    });
    if (!res.ok) throw serviceUnavailable("Failed to fetch GitLab profile");
    const p = (await res.json()) as {
      id: number;
      username: string;
      name: string | null;
      avatar_url: string | null;
      email: string | null;
    };

    const email = p.email?.trim().toLowerCase() ?? null;
    if (!email) throw conflict("No email available from GitLab");

    return {
      provider,
      providerAccountId: String(p.id),
      email,
      emailVerified: true,
      name: p.name ?? p.username,
      avatarUrl: p.avatar_url ?? null,
      usernameHint: p.username,
    };
  }

  if (provider === "bitbucket") {
    const res = await fetch("https://api.bitbucket.org/2.0/user", {
      headers: { ...headers, "user-agent": "harbook" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
    });
    if (!res.ok) throw serviceUnavailable("Failed to fetch Bitbucket profile");
    const p = (await res.json()) as {
      uuid: string;
      username: string;
      display_name: string | null;
      links?: { avatar?: { href?: string } };
    };

    // Bitbucket doesn't return email in user object, need to fetch separately
    const emailsRes = await fetch("https://api.bitbucket.org/2.0/user/emails", {
      headers: { ...headers, "user-agent": "harbook" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
    });

    let email: string | null = null;
    let verified = false;
    if (emailsRes.ok) {
      const emailsData = (await emailsRes.json()) as {
        values?: Array<{ email: string; is_primary: boolean; is_confirmed: boolean }>;
      };
      const primary =
        emailsData.values?.find((e) => e.is_primary && e.is_confirmed) ??
        emailsData.values?.find((e) => e.is_confirmed);
      if (primary) {
        email = primary.email.trim().toLowerCase();
        verified = true;
      }
    }

    if (!email) throw conflict("No verified email available from Bitbucket");

    return {
      provider,
      providerAccountId: p.uuid,
      email,
      emailVerified: verified,
      name: p.display_name ?? p.username,
      avatarUrl: p.links?.avatar?.href ?? null,
      usernameHint: p.username,
    };
  }

  if (provider === "salesforce") {
    const res = await fetch("https://login.salesforce.com/services/oauth2/userinfo", {
      headers: { ...headers, "user-agent": "harbook" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
    });
    if (!res.ok) throw serviceUnavailable("Failed to fetch Salesforce profile");
    const p = (await res.json()) as {
      sub: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
      preferred_username?: string;
    };

    const email = p.email?.trim().toLowerCase() ?? null;
    if (!email) throw conflict("No email available from Salesforce");

    return {
      provider,
      providerAccountId: p.sub,
      email,
      emailVerified: p.email_verified === true,
      name: p.name ?? null,
      avatarUrl: p.picture ?? null,
      usernameHint: p.preferred_username ?? email.split("@")[0]!,
    };
  }

  // github
  const res = await fetch("https://api.github.com/user", {
    headers: { ...headers, "user-agent": "harbook" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT),
  });
  if (!res.ok) throw serviceUnavailable("Failed to fetch GitHub profile");
  const p = (await res.json()) as {
    id: number;
    login: string;
    name: string | null;
    avatar_url: string;
    email: string | null;
  };

  let email = p.email?.trim().toLowerCase() ?? null;
  let verified = false;
  if (email) {
    verified = true;
  } else {
    const emailsRes = await fetch("https://api.github.com/user/emails", {
      headers: { ...headers, "user-agent": "harbook" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
    });
    if (emailsRes.ok) {
      const emails = (await emailsRes.json()) as Array<{
        email: string;
        primary: boolean;
        verified: boolean;
      }>;
      const primary = emails.find((e) => e.primary && e.verified) ?? emails.find((e) => e.verified);
      if (primary) {
        email = primary.email.trim().toLowerCase();
        verified = true;
      }
    }
  }
  if (!email) throw conflict("No verified email available from GitHub");

  return {
    provider,
    providerAccountId: String(p.id),
    email,
    emailVerified: verified,
    name: p.name ?? p.login,
    avatarUrl: p.avatar_url ?? null,
    usernameHint: p.login,
  };
}

export async function exchangeCodeForProfile(
  provider: OAuthProvider,
  code: string,
): Promise<NormalizedProfile> {
  const accessToken = await exchangeCode(provider, code);
  return fetchProfile(provider, accessToken);
}

async function generateUniqueUsername(hint: string, email: string): Promise<string> {
  let base = slugify(hint || email.split("@")[0]!, { lower: true, strict: true })
    .replace(/-/g, "_")
    .slice(0, 20);
  if (base.length < 3) base = `user_${base}`;

  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = attempt === 0 ? base : `${base.slice(0, 20)}_${suffix()}`;
    const existing = await authRepository.findByUsername(candidate);
    if (!existing) return candidate;
  }
  return `user_${suffix()}${suffix()}`;
}

export async function findOrCreateOAuthUser(
  profile: NormalizedProfile,
  locale: string,
): Promise<AuthUser> {
  const existingAccount = await prisma.oAuthAccount.findUnique({
    where: {
      provider_providerAccountId: {
        provider: profile.provider,
        providerAccountId: profile.providerAccountId,
      },
    },
  });
  if (existingAccount) {
    const user = await authRepository.findById(existingAccount.userId);
    if (!user) throw unauthorized();
    return user;
  }

  const existingUser = await authRepository.findByEmail(profile.email);
  if (existingUser) {
    if (existingUser.status === "DELETED" || existingUser.status === "BANNED") throw forbidden();
    if (!profile.emailVerified) {
      throw conflict("An account with this email already exists");
    }
    await prisma.$transaction([
      prisma.oAuthAccount.create({
        data: {
          provider: profile.provider,
          providerAccountId: profile.providerAccountId,
          userId: existingUser.id,
          profile: {
            email: profile.email,
            name: profile.name,
            avatarUrl: profile.avatarUrl,
          } as Prisma.InputJsonValue,
        },
      }),
      ...(existingUser.emailVerifiedAt
        ? []
        : [
            prisma.user.update({
              where: { id: existingUser.id },
              data: { emailVerifiedAt: new Date(), status: "ACTIVE" },
            }),
          ]),
    ]);
    return (await authRepository.findById(existingUser.id))!;
  }

  const role = await authRepository.getRoleIdByKey("AUTHOR");
  if (!role) throw serviceUnavailable("Roles are not seeded yet — run: npm run db:seed");

  const username = await generateUniqueUsername(profile.usernameHint, profile.email);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: profile.email,
        username,
        name: profile.name,
        avatarUrl: profile.avatarUrl,
        locale,
        roleId: role.id,
        emailVerifiedAt: profile.emailVerified ? new Date() : null,
        notificationPreferences: { create: {} },
      },
    });
    await tx.oAuthAccount.create({
      data: {
        provider: profile.provider,
        providerAccountId: profile.providerAccountId,
        userId: user.id,
        profile: {
          email: profile.email,
          name: profile.name,
          avatarUrl: profile.avatarUrl,
        } as Prisma.InputJsonValue,
      },
    });
    return user;
  });

  logger.info({ userId: created.id, provider: profile.provider }, "OAuth user created");
  return (await authRepository.findById(created.id))!;
}

export type OAuthLoginOutcome =
  | { kind: "session"; user: SessionUser; tokens: TokenPair }
  | { kind: "twoFactor"; challengeToken: string };

/**
 * SECURITY FIX: OAuth logins are now subject to the exact same 2FA gate as
 * password logins. Before this change, any linked OAuth provider bypassed
 * two-factor authentication entirely.
 */
export async function completeOAuthLogin(
  user: AuthUser,
  meta: SessionMeta,
): Promise<OAuthLoginOutcome> {
  if (user.status === "BANNED" || user.status === "SUSPENDED") throw forbidden();
  if (user.status === "DELETED") throw unauthorized();

  // 2FA enabled → issue a challenge instead of a session.
  if (user.twoFactorEnabled) {
    const challengeToken = await signTwoFactorChallenge(user.id, true);
    return { kind: "twoFactor", challengeToken };
  }

  await authRepository.touchLastLogin(user.id);
  const session = await createSession(user.id, { ...meta, rememberMe: true });
  const accessToken = await signAccessToken({
    userId: user.id,
    roleKey: user.role.key as RoleKey,
    sessionId: session.sessionId,
  });
  return {
    kind: "session",
    user: toSessionUser(user),
    tokens: {
      accessToken,
      refreshToken: session.refreshToken,
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    },
  };
}

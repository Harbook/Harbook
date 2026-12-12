import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { getBearerToken, verifyAccessToken } from "@/server/auth/jwt.service";
import { forbidden, emailNotVerified, unauthorized } from "@/server/core/errors";
import { hasPermission, type PermissionKey, type RoleKey } from "@/config/permissions";
import type { AuthContext } from "@/types/auth.types";

/**
 * Resolves the authenticated user for API routes.
 * The JWT proves identity; the DB (cached 60s) is the source of truth
 * for role, permissions and account status.
 */

const CACHE_TTL_MS = 60_000;

interface CachedAuth {
  roleKey: RoleKey;
  permissions: string[];
  emailVerified: boolean;
  expiresAt: number;
}

const cache = new Map<string, CachedAuth>();

export async function getAuthContext(req: NextRequest): Promise<AuthContext | null> {
  const token = req.cookies.get(ACCESS_TOKEN_COOKIE)?.value ?? getBearerToken(req);
  if (!token) return null;

  const payload = await verifyAccessToken(token);
  if (!payload) return null;

  const cached = cache.get(payload.sub);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      userId: payload.sub,
      roleKey: cached.roleKey,
      permissions: cached.permissions,
      emailVerified: cached.emailVerified,
      sessionId: payload.sid,
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: {
      status: true,
      emailVerifiedAt: true,
      role: {
        select: {
          key: true,
          permissions: { select: { permission: { select: { key: true } } } },
        },
      },
    },
  });

  if (
    !user ||
    user.status === "DELETED" ||
    user.status === "BANNED" ||
    user.status === "SUSPENDED"
  ) {
    cache.delete(payload.sub);
    return null;
  }

  const entry: CachedAuth = {
    roleKey: user.role.key as RoleKey,
    permissions: user.role.permissions.map((rp) => rp.permission.key),
    emailVerified: user.emailVerifiedAt !== null,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };

  if (cache.size > 10_000) {
    const now = Date.now();
    for (const [key, value] of cache) {
      if (value.expiresAt <= now) cache.delete(key);
    }
  }
  cache.set(payload.sub, entry);

  return {
    userId: payload.sub,
    roleKey: entry.roleKey,
    permissions: entry.permissions,
    emailVerified: entry.emailVerified,
    sessionId: payload.sid,
  };
}

export async function requireAuth(req: NextRequest): Promise<AuthContext> {
  const ctx = await getAuthContext(req);
  if (!ctx) throw unauthorized();
  return ctx;
}

export function assertPermission(ctx: AuthContext, key: PermissionKey): void {
  if (!hasPermission(ctx.permissions, key)) throw forbidden();
}

export function assertEmailVerified(ctx: AuthContext): void {
  if (!ctx.emailVerified) throw emailNotVerified();
}

/** Call after role/permission/status changes so checks pick them up immediately. */
export function invalidateAuthCache(userId?: string): void {
  if (userId) cache.delete(userId);
  else cache.clear();
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

export function getUserAgent(req: NextRequest): string {
  return req.headers.get("user-agent") ?? "unknown";
}

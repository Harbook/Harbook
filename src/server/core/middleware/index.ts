import type { NextRequest } from "next/server";
import { nanoid } from "nanoid";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { env } from "@/config/env";
import { forbidden, rateLimited } from "@/server/core/errors";
import { handleApiError, REQUEST_ID_HEADER } from "@/server/core/response";
import {
  assertEmailVerified,
  assertPermission,
  getAuthContext,
  getClientIp,
  getUserAgent,
  requireAuth,
} from "@/server/core/context";
import type { PermissionKey } from "@/config/permissions";
import type { AuthContext } from "@/types/auth.types";

/**
 * withApi — the single wrapper for ALL API route handlers.
 * Handles: request id, params (Next 15 Promise), optional/required auth,
 * permission checks, email-verification gate, CSRF hardening, rate limiting,
 * and unified error responses.
 *
 * Usage:
 *   export const GET = withApi(async (req, { params, auth }) => { ... });
 *   export const POST = withApi(handler, { auth: true, permissions: ["content:create"] });
 *
 * NOTE: Stripe webhook routes must NOT use this wrapper (raw body + signature).
 */

export interface RouteContext<P = Record<string, string>> {
  requestId: string;
  ip: string;
  userAgent: string;
  auth: AuthContext | null;
  params: P;
}

export interface ApiOptions {
  auth?: boolean;
  permissions?: PermissionKey[];
  requireVerifiedEmail?: boolean;
  rateLimit?: { limit: number; windowSeconds: number; name?: string };
}

type Handler<P> = (req: NextRequest, ctx: RouteContext<P>) => Promise<Response>;

/**
 * Next.js 15.5.29 expects the second argument to be `RouteContext` with a
 * required `params: Promise<...>`. We type it that way so the wrapper
 * satisfies `ParamCheck<RouteContext>`.
 */
interface NextSegment<P> {
  params: Promise<P>;
}

export function withApi<P = Record<string, string>>(
  handler: Handler<P>,
  options: ApiOptions = {},
) {
  return async (
    req: NextRequest,
    segment: NextSegment<P>,
  ): Promise<Response> => {
    const requestId = nanoid();
    try {
      assertSameOrigin(req);

      // Next.js always provides `segment` for dynamic routes and
      // `{ params: Promise<{}> }` for static ones. Be defensive anyway.
      const params = segment?.params ? await segment.params : ({} as P);

      const auth =
        options.auth || options.permissions?.length || options.requireVerifiedEmail
          ? await requireAuth(req)
          : await getAuthContext(req);

      if (options.permissions?.length) {
        for (const key of options.permissions) assertPermission(auth!, key);
      }
      if (options.requireVerifiedEmail) assertEmailVerified(auth!);

      if (options.rateLimit) {
        const name = options.rateLimit.name ?? new URL(req.url).pathname;
        const key = `${name}:${auth?.userId ?? getClientIp(req)}`;
        await enforceRateLimit(key, options.rateLimit.limit, options.rateLimit.windowSeconds);
      }

      const response = await handler(req, {
        requestId,
        ip: getClientIp(req),
        userAgent: getUserAgent(req),
        auth,
        params,
      });
      response.headers.set(REQUEST_ID_HEADER, requestId);
      return response;
    } catch (error) {
      return handleApiError(error, requestId);
    }
  };
}

/** Narrow helper for handlers declared with auth: true. */
export function requireRouteAuth<P>(ctx: RouteContext<P>): AuthContext {
  if (!ctx.auth) throw forbidden();
  return ctx.auth;
}

// ----------------------------- CSRF hardening -----------------------------
// Cookies are SameSite=Lax; additionally block cross-origin mutating requests
// and require JSON/multipart content types on body-carrying methods.

function assertSameOrigin(req: NextRequest): void {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;

  const origin = req.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== req.nextUrl.host) {
        throw forbidden("Cross-origin request blocked");
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AppError") throw error;
      throw forbidden("Invalid origin");
    }
  }

  if (method === "POST" || method === "PUT" || method === "PATCH") {
    const contentType = req.headers.get("content-type") ?? "";
    const allowed =
      contentType.includes("application/json") || contentType.includes("multipart/form-data");
    if (!allowed) throw forbidden("Unsupported content type for this endpoint");
  }
}

// ----------------------------- Rate limiting -----------------------------
// Upstash when configured (production-safe, distributed);
// in-memory fixed window otherwise (dev only — not multi-instance safe).

const upstashLimiters = new Map<string, Ratelimit>();
const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

async function enforceRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<void> {
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    const cacheKey = `${limit}:${windowSeconds}`;
    let limiter = upstashLimiters.get(cacheKey);
    if (!limiter) {
      limiter = new Ratelimit({
        redis: new Redis({
          url: env.UPSTASH_REDIS_REST_URL,
          token: env.UPSTASH_REDIS_REST_TOKEN,
        }),
        limiter: Ratelimit.slidingWindow(limit, `${windowSeconds}s`),
        prefix: "up:rl",
      });
      upstashLimiters.set(cacheKey, limiter);
    }
    const result = await limiter.limit(key);
    if (!result.success) {
      throw rateLimited(Math.max(1, Math.ceil((result.reset - Date.now()) / 1000)));
    }
    return;
  }

  const now = Date.now();
  const bucket = memoryBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
  } else {
    bucket.count += 1;
    if (bucket.count > limit) {
      throw rateLimited(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)));
    }
  }

  if (memoryBuckets.size > 10_000) {
    for (const [k, v] of memoryBuckets) {
      if (v.resetAt <= now) memoryBuckets.delete(k);
    }
  }
}
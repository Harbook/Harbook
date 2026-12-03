import { SignJWT, jwtVerify } from "jose";
import { env } from "@/config/env";
import type { AccessTokenPayload } from "@/types/auth.types";
import type { RoleKey } from "@/config/permissions";

/**
 * Access tokens: short-lived JWTs (HS256), verifiable in the Edge runtime.
 * Refresh tokens: opaque random strings, stored HASHED in Session (see lib/crypto
 * and session.service in the auth batch) — never JWTs.
 */

const ISSUER = "harbook";
const AUDIENCE = "up-api";

function secretKey(): Uint8Array {
  return new TextEncoder().encode(env.JWT_ACCESS_SECRET);
}

export async function signAccessToken(input: {
  userId: string;
  roleKey: RoleKey;
  sessionId?: string;
}): Promise<string> {
  return new SignJWT({
    role: input.roleKey,
    sid: input.sessionId,
    typ: "access",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(input.userId)
    .setIssuedAt()
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(secretKey());
}

/** Returns the payload, or null when invalid/expired. Never throws. */
export async function verifyAccessToken(token: string): Promise<AccessTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    if (payload.typ !== "access" || typeof payload.sub !== "string") return null;
    if (typeof payload.role !== "string") return null;
    return {
      sub: payload.sub,
      role: payload.role as RoleKey,
      sid: typeof payload.sid === "string" ? payload.sid : undefined,
      typ: "access",
    };
  } catch {
    return null;
  }
}

/** Extract a Bearer token from the Authorization header (API clients). */
export function getBearerToken(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

import type { RoleKey } from "@/config/permissions";

/** Verified access-token JWT payload (jose). */
export interface AccessTokenPayload {
  sub: string; // user id
  role: RoleKey;
  sid?: string; // session id
  typ: "access";
}

/** DB-backed auth context resolved by core/context for API routes. */
export interface AuthContext {
  userId: string;
  roleKey: RoleKey;
  permissions: string[];
  emailVerified: boolean;
  sessionId?: string;
}

/** Client-facing "me" shape (returned by /auth/me and /users/me). */
export interface SessionUser {
  id: string;
  email: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  roleKey: RoleKey;
  locale: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
}

export interface RegisterPayload {
  email: string;
  username: string;
  password: string;
  name?: string;
  locale?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
  rememberMe?: boolean;
}

/** Returned by login/refresh (refresh token is ALSO set as HttpOnly cookie). */
export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number; // seconds
}

/** When 2FA is enabled, login returns a challenge instead of tokens. */
export interface TwoFactorChallenge {
  twoFactorRequired: true;
  challengeToken: string;
}

export type LoginResult = TokenPair | TwoFactorChallenge;

export function isTwoFactorChallenge(result: LoginResult): result is TwoFactorChallenge {
  return (result as TwoFactorChallenge).twoFactorRequired === true;
}

import { hashSync } from "bcryptjs";
import { env } from "@/config/env";
import { authRepository, type AuthUser } from "@/server/auth/auth.repository";
import { hashPassword, verifyPassword } from "@/server/auth/password.service";
import {
  createSession,
  revokeAllUserSessions,
  revokeByRefreshToken,
  rotateSession,
  type SessionMeta,
} from "@/server/auth/session.service";
import { signAccessToken } from "@/server/auth/jwt.service";
import { signTwoFactorChallenge } from "@/server/auth/two-factor.service";
import { issueAndSendVerification } from "@/server/auth/email-verification.service";
import { conflict, forbidden, unauthorized } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import type { RoleKey } from "@/config/permissions";
import type {
  LoginPayload,
  LoginResult,
  RegisterPayload,
  SessionUser,
  TokenPair,
} from "@/types/auth.types";

const logger = createLogger("auth-service");

// Fixed dummy hash so login timing doesn't reveal whether an email exists.
const DUMMY_HASH = hashSync("timing-attack-mitigation-dummy", 12);

const DEFAULT_SIGNUP_ROLE: RoleKey = "AUTHOR";

export function toSessionUser(user: AuthUser): SessionUser {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    name: user.name,
    avatarUrl: user.avatarUrl,
    roleKey: user.role.key as RoleKey,
    locale: user.locale,
    emailVerified: user.emailVerifiedAt !== null,
    twoFactorEnabled: user.twoFactorEnabled,
    createdAt: user.createdAt.toISOString(),
  };
}

function assertActive(user: AuthUser): void {
  if (user.status === "BANNED") throw forbidden("This account has been banned");
  if (user.status === "SUSPENDED") throw forbidden("This account is suspended");
  if (user.status === "DELETED") throw unauthorized();
}

async function issueTokens(user: AuthUser, meta: SessionMeta): Promise<TokenPair> {
  const session = await createSession(user.id, meta);
  const accessToken = await signAccessToken({
    userId: user.id,
    roleKey: user.role.key as RoleKey,
    sessionId: session.sessionId,
  });
  return {
    accessToken,
    refreshToken: session.refreshToken,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
  };
}

// ----------------------------- Register -----------------------------

export async function register(
  input: RegisterPayload,
  meta: SessionMeta,
): Promise<{ user: SessionUser; tokens: TokenPair }> {
  const exists = await authRepository.existsByEmailOrUsername(input.email, input.username);
  if (exists.email) throw conflict("An account with this email already exists", { field: "email" });
  if (exists.username) throw conflict("This username is taken", { field: "username" });

  const role = await authRepository.getRoleIdByKey(DEFAULT_SIGNUP_ROLE);
  if (!role) throw forbidden("Roles are not seeded yet — run: npm run db:seed");

  const passwordHash = await hashPassword(input.password);
  const user = await authRepository.create({
    email: input.email,
    username: input.username,
    passwordHash,
    name: input.name,
    locale: input.locale ?? "en",
    roleId: role.id,
  });

  // Email failure must not block registration — user can resend later.
  try {
    await issueAndSendVerification(user);
  } catch (error) {
    logger.error({ err: error, userId: user.id }, "Verification email failed at registration");
  }

  const tokens = await issueTokens(user, meta);
  logger.info({ userId: user.id }, "User registered");
  return { user: toSessionUser(user), tokens };
}

// ----------------------------- Login -----------------------------

export async function login(
  input: LoginPayload,
  meta: SessionMeta,
): Promise<{ result: LoginResult; user: SessionUser | null }> {
  const user = await authRepository.findByEmail(input.email);

  if (!user) {
    await verifyPassword(input.password, DUMMY_HASH); // constant-ish timing
    throw unauthorized("Invalid email or password");
  }
  assertActive(user);

  if (!(await verifyPassword(input.password, user.passwordHash))) {
    throw unauthorized("Invalid email or password");
  }

  if (user.twoFactorEnabled) {
    const challengeToken = await signTwoFactorChallenge(user.id, input.rememberMe ?? true);
    return { result: { twoFactorRequired: true, challengeToken }, user: null };
  }

  await authRepository.touchLastLogin(user.id);
  const tokens = await issueTokens(user, { ...meta, rememberMe: input.rememberMe ?? true });
  return { result: tokens, user: toSessionUser(user) };
}

// ----------------------------- Refresh -----------------------------

export async function refreshSession(
  refreshToken: string,
  meta: SessionMeta,
): Promise<{ user: SessionUser; tokens: TokenPair }> {
  const rotated = await rotateSession(refreshToken, meta);

  const user = await authRepository.findById(rotated.userId);
  if (
    !user ||
    user.status === "DELETED" ||
    user.status === "BANNED" ||
    user.status === "SUSPENDED"
  ) {
    await revokeAllUserSessions(rotated.userId);
    throw unauthorized();
  }

  const accessToken = await signAccessToken({
    userId: user.id,
    roleKey: user.role.key as RoleKey,
    sessionId: rotated.sessionId,
  });

  return {
    user: toSessionUser(user),
    tokens: {
      accessToken,
      refreshToken: rotated.refreshToken,
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    },
  };
}

// ----------------------------- Logout / Me -----------------------------

export async function logout(refreshToken: string | undefined): Promise<void> {
  if (refreshToken) await revokeByRefreshToken(refreshToken);
}

export async function logoutAll(userId: string): Promise<number> {
  return revokeAllUserSessions(userId);
}

export async function getSessionUser(userId: string): Promise<SessionUser> {
  const user = await authRepository.findById(userId);
  if (!user) throw unauthorized();
  assertActive(user);
  return toSessionUser(user);
}

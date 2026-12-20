import { toSessionUser } from "@/server/auth/auth.service";
import { hashPassword, verifyPassword } from "@/server/auth/password.service";
import { invalidateAuthCache } from "@/server/core/context";
import { badRequest, conflict, unauthorized } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { userRepository } from "@/server/users/user.repository";
import type { ChangePasswordInput, UpdateProfileInput } from "@/server/users/user.schema";
import type { SessionUser } from "@/types/auth.types";

const logger = createLogger("user-service");

export interface UserProfile extends SessionUser {
  bio: string | null;
  coverUrl: string | null;
  timezone: string;
  preferences: Record<string, unknown>;
}

export interface DeleteAccountInput {
  password?: string;
  confirm: true;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export async function getMyProfile(userId: string): Promise<UserProfile> {
  const user = await userRepository.findById(userId);
  if (!user || user.status === "DELETED") throw unauthorized();

  return {
    ...toSessionUser(user),
    bio: user.bio,
    coverUrl: user.coverUrl,
    timezone: user.timezone,
    preferences: asRecord(user.preferences),
  };
}

export async function updateMyProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<UserProfile> {
  if (input.username && (await userRepository.usernameTaken(input.username, userId))) {
    throw conflict("This username is taken", { field: "username" });
  }

  await userRepository.updateProfile(userId, {
    ...(input.name !== undefined ? { name: input.name?.trim() || null } : {}),
    ...(input.username !== undefined ? { username: input.username } : {}),
    ...(input.bio !== undefined ? { bio: input.bio?.trim() || null } : {}),
    ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
    ...(input.coverUrl !== undefined ? { coverUrl: input.coverUrl } : {}),
    ...(input.locale !== undefined ? { locale: input.locale } : {}),
    ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
  });

  invalidateAuthCache(userId);
  logger.info({ userId }, "Profile updated");
  return getMyProfile(userId);
}

export async function changeMyPassword(
  userId: string,
  input: ChangePasswordInput,
  currentSessionId?: string,
): Promise<{ changed: true; revokedSessions: number }> {
  const user = await userRepository.findById(userId);
  if (!user) throw unauthorized();

  if (!user.passwordHash) {
    throw badRequest("This account uses social login. Set a password via the reset-password flow.");
  }
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw unauthorized("Current password is incorrect");
  }

  await userRepository.setPassword(userId, await hashPassword(input.newPassword));

  const revokedSessions = input.revokeOtherSessions
    ? await userRepository.revokeOtherSessions(userId, currentSessionId)
    : 0;

  logger.info({ userId, revokedSessions }, "Password changed");
  return { changed: true, revokedSessions };
}

/**
 * Soft delete + anonymization. Published commerce records stay intact
 * (orders/products reference the user with ON DELETE RESTRICT), while the
 * identity is scrubbed and every session is revoked immediately.
 */
export async function deleteMyAccount(userId: string, input: DeleteAccountInput): Promise<void> {
  const user = await userRepository.findById(userId);
  if (!user || user.status === "DELETED") throw unauthorized();

  if (user.passwordHash) {
    if (!input.password) throw badRequest("Password is required to delete this account");
    if (!(await verifyPassword(input.password, user.passwordHash))) {
      throw unauthorized("Password is incorrect");
    }
  }

  await userRepository.revokeOtherSessions(userId);
  await userRepository.softDelete(userId);
  invalidateAuthCache(userId);

  logger.info({ userId }, "Account deleted");
}

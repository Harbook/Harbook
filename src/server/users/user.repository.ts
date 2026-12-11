import { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import type { AuthUser } from "@/server/auth/auth.repository";

const roleInclude = { role: { select: { key: true } } } as const;

export const userRepository = {
  findById(id: string): Promise<AuthUser | null> {
    return prisma.user.findUnique({ where: { id }, include: roleInclude });
  },

  findByUsername(username: string): Promise<AuthUser | null> {
    return prisma.user.findUnique({ where: { username }, include: roleInclude });
  },

  async usernameTaken(username: string, excludeUserId: string): Promise<boolean> {
    const found = await prisma.user.findFirst({
      where: { username, NOT: { id: excludeUserId } },
      select: { id: true },
    });
    return found !== null;
  },

  updateProfile(
    id: string,
    data: {
      name?: string | null;
      username?: string;
      bio?: string | null;
      avatarUrl?: string | null;
      coverUrl?: string | null;
      locale?: string;
      timezone?: string;
    },
  ): Promise<AuthUser> {
    return prisma.user.update({ where: { id }, data, include: roleInclude });
  },

  async setPassword(id: string, passwordHash: string): Promise<void> {
    await prisma.user.update({ where: { id }, data: { passwordHash } });
  },

  async revokeOtherSessions(userId: string, keepSessionId?: string): Promise<number> {
    const result = await prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(keepSessionId ? { id: { not: keepSessionId } } : {}),
      },
      data: { revokedAt: new Date() },
    });
    return result.count;
  },

  async updatePreferences(
    id: string,
    data: { locale?: string; timezone?: string; preferences: Record<string, unknown> },
  ): Promise<{ locale: string; timezone: string; preferences: Prisma.JsonValue }> {
    return prisma.user.update({
      where: { id },
      data: {
        ...(data.locale ? { locale: data.locale } : {}),
        ...(data.timezone ? { timezone: data.timezone } : {}),
        preferences: data.preferences as Prisma.InputJsonValue,
      },
      select: { locale: true, timezone: true, preferences: true },
    });
  },

  /** Soft delete + anonymize (used by the delete-account endpoint later). */
  async softDelete(id: string): Promise<void> {
    await prisma.user.update({
      where: { id },
      data: {
        status: "DELETED",
        deletedAt: new Date(),
        email: `deleted_${id}@deleted.local`,
        username: `deleted_${id}`.slice(0, 30),
        passwordHash: null,
        name: null,
        bio: null,
        avatarUrl: null,
        coverUrl: null,
        twoFactorEnabled: false,
        twoFactorSecret: null,
        twoFactorBackupCodes: Prisma.DbNull,
      },
    });
  },
};

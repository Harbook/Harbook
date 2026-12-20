import { Prisma, type TokenPurpose } from "@prisma/client";
import { prisma } from "@/server/database/prisma";

/** Data access for the auth domain (users + auth tokens). */
export type AuthUser = Prisma.UserGetPayload<{
  include: { role: { select: { key: true } } };
}>;

const roleInclude = { role: { select: { key: true } } } as const;

export const authRepository = {
  findByEmail(email: string): Promise<AuthUser | null> {
    return prisma.user.findUnique({ where: { email }, include: roleInclude });
  },

  findByUsername(username: string): Promise<AuthUser | null> {
    return prisma.user.findUnique({ where: { username }, include: roleInclude });
  },

  findById(id: string): Promise<AuthUser | null> {
    return prisma.user.findUnique({ where: { id }, include: roleInclude });
  },

  async existsByEmailOrUsername(
    email: string,
    username: string,
  ): Promise<{ email: boolean; username: boolean }> {
    const rows = await prisma.user.findMany({
      where: { OR: [{ email }, { username }] },
      select: { email: true, username: true },
    });
    return {
      email: rows.some((r) => r.email === email),
      username: rows.some((r) => r.username === username),
    };
  },

  getRoleIdByKey(key: string): Promise<{ id: string } | null> {
    return prisma.role.findUnique({ where: { key }, select: { id: true } });
  },

  /** Creates the user + default notification preferences atomically. */
  create(data: {
    email: string;
    username: string;
    passwordHash: string;
    name?: string;
    locale: string;
    roleId: string;
  }): Promise<AuthUser> {
    return prisma.user.create({
      data: {
        email: data.email,
        username: data.username,
        passwordHash: data.passwordHash,
        name: data.name,
        locale: data.locale,
        roleId: data.roleId,
        notificationPreferences: { create: {} },
      },
      include: roleInclude,
    });
  },

  async setPassword(userId: string, passwordHash: string): Promise<void> {
    await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
  },

  async markEmailVerified(userId: string): Promise<void> {
    await prisma.user.update({
      where: { id: userId },
      data: { emailVerifiedAt: new Date(), status: "ACTIVE" },
    });
  },

  async touchLastLogin(userId: string): Promise<void> {
    await prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  },

  async setTwoFactorSecret(userId: string, secret: string | null): Promise<void> {
    await prisma.user.update({ where: { id: userId }, data: { twoFactorSecret: secret } });
  },

  async setTwoFactorEnabled(
    userId: string,
    enabled: boolean,
    backupCodeHashes: string[] | null,
  ): Promise<void> {
    await prisma.user.update({
      where: { id: userId },
      data: {
        twoFactorEnabled: enabled,
        twoFactorBackupCodes: backupCodeHashes ?? Prisma.DbNull,
        ...(enabled ? {} : { twoFactorSecret: null }),
      },
    });
  },

  async updateBackupCodes(userId: string, hashes: string[]): Promise<void> {
    await prisma.user.update({ where: { id: userId }, data: { twoFactorBackupCodes: hashes } });
  },

  // ----------------------------- Auth tokens -----------------------------

  findAuthToken(tokenHash: string, purpose: TokenPurpose) {
    return prisma.authToken.findUnique({ where: { tokenHash, purpose } });
  },

  /**
   * Newest unconsumed, unexpired token for an identifier + purpose.
   * Used for resend cooldowns (email OTP) without leaking raw values.
   */
  findActiveAuthToken(identifier: string, purpose: TokenPurpose) {
    return prisma.authToken.findFirst({
      where: { identifier, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
  },

  createAuthToken(data: {
    userId: string;
    purpose: TokenPurpose;
    identifier: string;
    tokenHash: string;
    expiresAt: Date;
  }) {
    return prisma.authToken.create({ data });
  },

  async invalidateTokens(identifier: string, purpose: TokenPurpose): Promise<void> {
    await prisma.authToken.updateMany({
      where: { identifier, purpose, consumedAt: null },
      data: { consumedAt: new Date() },
    });
  },

  async consumeAuthToken(id: string): Promise<void> {
    await prisma.authToken.update({ where: { id }, data: { consumedAt: new Date() } });
  },

  /** Verify email + consume token atomically. */
  async verifyEmailWithToken(userId: string, tokenId: string): Promise<void> {
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { emailVerifiedAt: new Date(), status: "ACTIVE" },
      }),
      prisma.authToken.update({ where: { id: tokenId }, data: { consumedAt: new Date() } }),
    ]);
  },

  /** Reset password + consume token atomically. */
  async resetPasswordWithToken(
    userId: string,
    tokenId: string,
    passwordHash: string,
  ): Promise<void> {
    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      prisma.authToken.update({ where: { id: tokenId }, data: { consumedAt: new Date() } }),
    ]);
  },
};

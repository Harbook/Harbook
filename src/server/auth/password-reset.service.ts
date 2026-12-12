import { authRepository } from "@/server/auth/auth.repository";
import { hashPassword } from "@/server/auth/password.service";
import { revokeAllUserSessions } from "@/server/auth/session.service";
import { generateSecureToken, hashToken } from "@/lib/crypto";
import { RESET_TOKEN_TTL_MINUTES } from "@/config/constants";
import { badRequest } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { renderAuthEmail, sendEmail } from "@/server/notifications/email.service";
import { absoluteUrl } from "@/lib/utils";
import { siteConfig } from "@/config/site";

const logger = createLogger("password-reset");

/**
 * Silent by design: always returns without revealing whether the email exists.
 * Resetting the password revokes every session (all devices logged out).
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const user = await authRepository.findByEmail(email);
  if (!user || !user.passwordHash || user.status === "DELETED" || user.status === "BANNED") return;

  try {
    await authRepository.invalidateTokens(user.email, "PASSWORD_RESET");

    const token = generateSecureToken(32);
    await authRepository.createAuthToken({
      userId: user.id,
      purpose: "PASSWORD_RESET",
      identifier: user.email,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60_000),
    });

    const link = absoluteUrl(`/${user.locale}/reset-password?token=${token}`);
    const { html, text } = renderAuthEmail({
      title: `Reset your password — ${siteConfig.name}`,
      body: `We received a request to reset your password. This link expires in ${RESET_TOKEN_TTL_MINUTES} minutes. If you didn't request this, ignore this email — your password won't change.`,
      actionUrl: link,
      actionLabel: "Reset password",
    });

    await sendEmail({ to: user.email, subject: "Reset your password", html, text });
  } catch (error) {
    logger.error({ err: error, userId: user.id }, "Password reset email failed");
  }
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  const record = await authRepository.findAuthToken(hashToken(token), "PASSWORD_RESET");

  if (!record || record.consumedAt || record.expiresAt.getTime() <= Date.now()) {
    throw badRequest("Invalid or expired reset link");
  }

  const passwordHash = await hashPassword(newPassword);
  await authRepository.resetPasswordWithToken(record.userId, record.id, passwordHash);
  await revokeAllUserSessions(record.userId);

  logger.info({ userId: record.userId }, "Password reset — all sessions revoked");
}

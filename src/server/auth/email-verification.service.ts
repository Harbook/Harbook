import { authRepository } from "@/server/auth/auth.repository";
import { generateSecureToken, hashToken } from "@/lib/crypto";
import { EMAIL_TOKEN_TTL_MINUTES } from "@/config/constants";
import { badRequest } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { renderAuthEmail, sendEmail } from "@/server/notifications/email.service";
import { absoluteUrl } from "@/lib/utils";
import { siteConfig } from "@/config/site";

const logger = createLogger("email-verification");

/** Issue a fresh verification token (invalidating old ones) and email the link. */
export async function issueAndSendVerification(user: {
  id: string;
  email: string;
  name: string | null;
  locale: string;
}): Promise<void> {
  await authRepository.invalidateTokens(user.email, "EMAIL_VERIFICATION");

  const token = generateSecureToken(32);
  await authRepository.createAuthToken({
    userId: user.id,
    purpose: "EMAIL_VERIFICATION",
    identifier: user.email,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + EMAIL_TOKEN_TTL_MINUTES * 60_000),
  });

  const link = absoluteUrl(`/${user.locale}/verify-email?token=${token}`);
  const { html, text } = renderAuthEmail({
    title: `Verify your email — ${siteConfig.name}`,
    body: `Hi ${user.name ?? user.email}, confirm this address to activate publishing on your account. This link expires in ${EMAIL_TOKEN_TTL_MINUTES} minutes.`,
    actionUrl: link,
    actionLabel: "Verify email",
  });

  await sendEmail({ to: user.email, subject: "Verify your email", html, text });
}

/** Consume a verification token. Idempotent for already-verified users. */
export async function verifyEmailToken(token: string): Promise<void> {
  const record = await authRepository.findAuthToken(hashToken(token), "EMAIL_VERIFICATION");

  if (!record || record.consumedAt || record.expiresAt.getTime() <= Date.now()) {
    throw badRequest("Invalid or expired verification link");
  }

  await authRepository.verifyEmailWithToken(record.userId, record.id);
  logger.info({ userId: record.userId }, "Email verified");
}

/** Silent resend — never reveals whether the email exists or is verified. */
export async function resendVerification(email: string): Promise<void> {
  const user = await authRepository.findByEmail(email);
  if (!user || user.emailVerifiedAt || user.status === "DELETED") return;

  try {
    await issueAndSendVerification(user);
  } catch (error) {
    logger.error({ err: error, userId: user.id }, "Failed to send verification email");
  }
}

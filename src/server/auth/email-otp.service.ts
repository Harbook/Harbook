import { randomInt } from "node:crypto";
import { authRepository } from "@/server/auth/auth.repository";
import { hashToken } from "@/lib/crypto";
import {
  EMAIL_CODE_RESEND_COOLDOWN_SECONDS,
  EMAIL_CODE_TTL_MINUTES,
} from "@/config/constants";
import { rateLimited } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { renderAuthEmail, sendEmail } from "@/server/notifications/email.service";
import { absoluteUrl } from "@/lib/utils";
import { siteConfig } from "@/config/site";

/**
 * One-time login codes delivered by email — an alternative second factor
 * during the 2FA challenge (same security posture as TOTP: hashed at rest,
 * single-use, short TTL, resend cooldown, IP rate limiting on the route).
 */
const logger = createLogger("email-otp");

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(1, local.length - visible.length))}@${domain}`;
}

/** Generate, persist (hashed) and email a 6-digit login code. */
export async function requestLoginEmailCode(user: {
  id: string;
  email: string;
  name: string | null;
}): Promise<{ maskedEmail: string }> {
  // Enforce a resend cooldown so the endpoint cannot be used to spam a mailbox.
  const active = await authRepository.findActiveAuthToken(user.email, "LOGIN_OTP");
  if (active) {
    const ageSeconds = Math.floor((Date.now() - active.createdAt.getTime()) / 1000);
    if (ageSeconds < EMAIL_CODE_RESEND_COOLDOWN_SECONDS) {
      throw rateLimited(EMAIL_CODE_RESEND_COOLDOWN_SECONDS - ageSeconds);
    }
  }

  // Invalidate previous codes: only the newest one may ever work.
  await authRepository.invalidateTokens(user.email, "LOGIN_OTP");

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await authRepository.createAuthToken({
    userId: user.id,
    purpose: "LOGIN_OTP",
    identifier: user.email,
    tokenHash: hashToken(code),
    expiresAt: new Date(Date.now() + EMAIL_CODE_TTL_MINUTES * 60_000),
  });

  const appName = siteConfig.name || "Harbook";
  const { html, text } = renderAuthEmail({
    title: `Your ${appName} sign-in code`,
    body: `Hi ${user.name ?? "there"}, use this code to finish signing in: ${code}. It expires in ${EMAIL_CODE_TTL_MINUTES} minutes. If this wasn't you, please change your password right away.`,
    actionUrl: absoluteUrl("/login"),
    actionLabel: "Open sign-in",
  });

  try {
    await sendEmail({ to: user.email, subject: `Your ${appName} sign-in code`, html, text });
  } catch (error) {
    logger.error({ err: error, userId: user.id }, "Failed to send login email code");
    throw error;
  }

  logger.info({ userId: user.id }, "Login email code issued");
  return { maskedEmail: maskEmail(user.email) };
}

/** Verify + consume a login email code. Returns the owning userId or null. */
export async function verifyLoginEmailCode(email: string, code: string): Promise<string | null> {
  const normalized = code.replace(/[\s-]/g, "");
  if (!/^\d{6}$/.test(normalized)) return null;
  const record = await authRepository.findAuthToken(hashToken(normalized), "LOGIN_OTP");
  if (!record) return null;
  if (record.identifier !== email) return null; // code belongs to another address
  if (record.consumedAt || record.expiresAt.getTime() <= Date.now()) return null;
  await authRepository.consumeAuthToken(record.id);
  return record.userId;
}
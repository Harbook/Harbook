import { Resend } from "resend";
import nodemailer from "nodemailer";
import { prisma } from "@/server/database/prisma";
import { env } from "@/config/env";
import { serviceUnavailable } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { absoluteUrl } from "@/lib/utils";
import type { OutboxHandler } from "@/server/jobs/outbox.service";

/**
 * Provider-agnostic email sending (Resend | Brevo | SMTP).
 * DEV fallback: when the selected provider has no credentials, emails are
 * logged instead of sent — auth flows work out of the box locally.
 * In production, missing credentials throw SERVICE_UNAVAILABLE.
 */

const logger = createLogger("email-service");

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface SendEmailResult {
  id: string;
  provider: string;
}

function parseFrom(from: string): { name: string; email: string } {
  const match = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  if (match) return { name: match[1] || "Harbook", email: match[2]! };
  return { name: "Harbook", email: from };
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const provider = env.EMAIL_PROVIDER;

  try {
    if (provider === "resend" && env.RESEND_API_KEY) {
      const resend = new Resend(env.RESEND_API_KEY);
      const result = await resend.emails.send({
        from: env.EMAIL_FROM,
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
      });
      if (result.error) throw new Error(result.error.message);
      return { id: result.data?.id ?? "unknown", provider };
    }

    if (provider === "brevo" && env.BREVO_API_KEY) {
      const sender = parseFrom(env.EMAIL_FROM);
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json" },
        body: JSON.stringify({
          sender,
          to: [{ email: input.to }],
          subject: input.subject,
          htmlContent: input.html,
          textContent: input.text,
        }),
      });
      if (!response.ok) throw new Error(`Brevo error ${response.status}: ${await response.text()}`);
      const data = (await response.json()) as { messageId?: string };
      return { id: data.messageId ?? "unknown", provider };
    }

    if (provider === "smtp" && env.SMTP_HOST) {
      const transport = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      });
      const info = await transport.sendMail({
        from: env.EMAIL_FROM,
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
      });
      return { id: info.messageId, provider };
    }

    // No credentials configured.
    if (env.NODE_ENV === "production") {
      throw serviceUnavailable(`Email provider "${provider}" is not configured`);
    }
    logger.warn(
      { to: input.to, subject: input.subject, text: input.text },
      "[DEV EMAIL] Provider not configured — email logged instead of sent",
    );
    return { id: "dev-log", provider: "dev-log" };
  } catch (error) {
    logger.error({ err: error, to: input.to, subject: input.subject }, "Email send failed");
    throw error;
  }
}

// ----------------------------- Simple auth template -----------------------------

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Minimal branded template for auth emails (rich templates come with notifications). */
export function renderAuthEmail(opts: {
  title: string;
  body: string;
  actionUrl: string;
  actionLabel: string;
}): { html: string; text: string } {
  const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;">
    <tr><td>
      <h1 style="margin:0 0 16px;font-size:20px;color:#18181b;">${escapeHtml(opts.title)}</h1>
      <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#3f3f46;">${escapeHtml(opts.body)}</p>
      <a href="${escapeHtml(opts.actionUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-size:14px;font-weight:bold;padding:12px 24px;border-radius:8px;">${escapeHtml(opts.actionLabel)}</a>
      <p style="margin:24px 0 0;font-size:12px;color:#71717a;">If the button doesn't work, copy this link:<br/><span style="word-break:break-all;">${escapeHtml(opts.actionUrl)}</span></p>
    </td></tr>
  </table>
</body></html>`;
  const text = `${opts.title}\n\n${opts.body}\n\n${opts.actionLabel}: ${opts.actionUrl}`;
  return { html, text };
}

// ----------------------------- Outbox handler -----------------------------

export interface EmailNotificationPayload {
  to: string;
  subject: string;
  title: string;
  body: string;
  actionUrl?: string;
  actionLabel?: string;
}

/**
 * Outbox handler: sends a templated email for every `notifications.email`
 * event. The producer (notification.service) enqueues these events after the
 * in-app notification is persisted, so failures here don't lose the in-app
 * copy.
 */
export const emailNotificationHandler: OutboxHandler<EmailNotificationPayload> = async (event) => {
  const { to, subject, title, body, actionUrl, actionLabel } = event.payload;

  if (!to || !subject) {
    logger.warn({ eventId: event.id }, "Email notification missing to/subject — skipping");
    return;
  }

  const { html, text } = renderAuthEmail({
    title,
    body,
    actionUrl: actionUrl ?? absoluteUrl("/notifications"),
    actionLabel: actionLabel ?? "Open notifications",
  });

  await sendEmail({ to, subject, html, text });
  logger.debug({ eventId: event.id, to, subject }, "Email notification sent");
};

/**
 * Enqueues an email-send job. Called from notification.service after the
 * in-app row is created. Safe to call in any environment — if the outbox
 * table is unreachable, the email simply doesn't get sent (in-app copy
 * survives).
 */
export async function enqueueEmailNotification(payload: EmailNotificationPayload): Promise<void> {
  try {
    const { outboxRepository } = await import("@/server/jobs/outbox.repository");
    await outboxRepository.enqueue(prisma, {
      topic: "notifications.email",
      payload,
      idempotencyKey: `email-${payload.to}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    });
  } catch (error) {
    logger.warn({ err: error }, "Failed to enqueue email notification");
  }
}

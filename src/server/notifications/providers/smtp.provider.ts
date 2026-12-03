import nodemailer from "nodemailer";
import { env } from "@/config/env";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("notifications:smtp");

export interface SmtpSendInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export async function sendViaSmtp(input: SmtpSendInput): Promise<{ id: string }> {
  if (!env.SMTP_HOST) throw new Error("SMTP_HOST is not configured");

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

  logger.debug({ messageId: info.messageId }, "SMTP email sent");
  return { id: info.messageId };
}

import { Resend } from "resend";
import { env } from "@/config/env";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("notifications:resend");

export interface ResendSendInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export async function sendViaResend(input: ResendSendInput): Promise<{ id: string }> {
  if (!env.RESEND_API_KEY) throw new Error("RESEND_API_KEY is not configured");

  const resend = new Resend(env.RESEND_API_KEY);
  const result = await resend.emails.send({
    from: env.EMAIL_FROM,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text,
  });

  if (result.error) {
    logger.error({ error: result.error }, "Resend send failed");
    throw new Error(result.error.message);
  }

  return { id: result.data?.id ?? "unknown" };
}

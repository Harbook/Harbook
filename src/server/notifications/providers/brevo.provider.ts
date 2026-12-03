import { env } from "@/config/env";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("notifications:brevo");

export interface BrevoSendInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

function parseFrom(from: string): { name: string; email: string } {
  const match = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  if (match) return { name: match[1] || "Harbook", email: match[2]! };
  return { name: "Harbook", email: from };
}

export async function sendViaBrevo(input: BrevoSendInput): Promise<{ id: string }> {
  if (!env.BREVO_API_KEY) throw new Error("BREVO_API_KEY is not configured");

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

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    logger.error({ status: response.status, detail }, "Brevo send failed");
    throw new Error(`Brevo error ${response.status}: ${detail}`);
  }

  const data = (await response.json()) as { messageId?: string };
  return { id: data.messageId ?? "unknown" };
}

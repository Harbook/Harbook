import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { emailSchema, parseBody, z } from "@/server/core/validation";
import { createLogger } from "@/server/core/logger";
import { sendEmail, renderAuthEmail } from "@/server/notifications/email.service";
import { env } from "@/config/env";
import { absoluteUrl } from "@/lib/utils";

const logger = createLogger("contact");

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  email: emailSchema,
  topic: z.enum(["general", "support", "billing", "copyright", "press"]),
  message: z.string().trim().min(20).max(4000),
});

/** Public contact intake — persisted for the admin inbox and mirrored to email. */
export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema);

    const record = await prisma.setting.upsert({
      where: { key: `contact:${Date.now()}:${Math.random().toString(36).slice(2, 8)}` },
      update: {},
      create: {
        key: `contact:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
        value: {
          ...input,
          userId: auth?.userId ?? null,
          ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
          receivedAt: new Date().toISOString(),
        } as never,
        description: `Contact form · ${input.topic}`,
      },
      select: { key: true },
    });

    const supportAddress = env.EMAIL_FROM.match(/<([^>]+)>/)?.[1] ?? env.EMAIL_FROM;
    const { html, text } = renderAuthEmail({
      title: `New ${input.topic} message from ${input.name}`,
      body: input.message,
      actionUrl: absoluteUrl("/admin/dashboard"),
      actionLabel: "Open admin",
    });

    await sendEmail({
      to: supportAddress,
      subject: `[Contact · ${input.topic}] ${input.name}`,
      html,
      text,
    }).catch((error) => logger.warn({ err: error }, "Contact notification email failed"));

    logger.info({ key: record.key, topic: input.topic }, "Contact message received");
    return created({ received: true, reference: record.key });
  },
  { rateLimit: { limit: 3, windowSeconds: 300, name: "contact" } },
);

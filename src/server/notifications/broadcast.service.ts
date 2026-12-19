import { prisma } from "@/server/database/prisma";
import {
  createNotification,
  type NotificationType,
} from "@/server/notifications/notification.service";
import { createLogger } from "@/server/core/logger";
import { badRequest } from "@/server/core/errors";

const logger = createLogger("broadcast-service");

export type BroadcastAudience = "everyone" | "authors" | "subscribers";

export interface BroadcastInput {
  title: string;
  body?: string | null;
  audience: BroadcastAudience;
  data?: Record<string, unknown>;
}

export interface BroadcastResult {
  sent: number;
  skipped: number;
}

async function resolveRecipients(audience: BroadcastAudience): Promise<string[]> {
  switch (audience) {
    case "everyone": {
      const rows = await prisma.user.findMany({
        where: { status: { not: "DELETED" } },
        select: { id: true },
        take: 10_000, // hard ceiling to avoid accidental mass writes
      });
      return rows.map((r) => r.id);
    }
    case "authors": {
      const rows = await prisma.user.findMany({
        where: {
          status: "ACTIVE",
          OR: [
            { articles: { some: { status: "PUBLISHED" } } },
            { books: { some: { status: "PUBLISHED" } } },
          ],
        },
        select: { id: true },
        take: 10_000,
      });
      return rows.map((r) => r.id);
    }
    case "subscribers": {
      const rows = await prisma.subscription.findMany({
        where: { status: { in: ["ACTIVE", "TRIALING"] } },
        select: { userId: true },
        distinct: ["userId"],
        take: 10_000,
      });
      return rows.map((r) => r.userId);
    }
    default:
      throw badRequest("Invalid audience");
  }
}

/**
 * Sends a "system" notification to every recipient resolved by the audience.
 * Returns counts for the admin UI. Capped at 10k recipients per broadcast to
 * protect the database from runaway calls — schedule multiple batches if needed.
 */
export async function broadcast(input: BroadcastInput): Promise<BroadcastResult> {
  if (!input.title.trim()) {
    throw badRequest("Broadcast title is required", { field: "title" });
  }

  const recipients = await resolveRecipients(input.audience);
  let sent = 0;
  let skipped = 0;

  for (const userId of recipients) {
    try {
      const created = await createNotification({
        userId,
        type: "system" as NotificationType,
        title: input.title,
        body: input.body ?? null,
        data: { ...(input.data ?? {}), audience: input.audience, broadcast: true },
      });
      if (created) sent++;
      else skipped++;
    } catch (error) {
      skipped++;
      logger.warn({ err: error, userId }, "Broadcast notification failed for one recipient");
    }
  }

  logger.info({ audience: input.audience, sent, skipped, title: input.title }, "Broadcast sent");
  return { sent, skipped };
}

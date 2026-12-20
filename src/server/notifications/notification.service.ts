import { prisma } from "@/server/database/prisma";
import { notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createLogger } from "@/server/core/logger";
import type { Paginated, PaginationQuery } from "@/types/api.types";

const logger = createLogger("notification-service");

export type NotificationType =
  | "follow"
  | "like"
  | "comment"
  | "sale"
  | "payout_approved"
  | "payout_rejected"
  | "new_chapter"
  | "collaboration"
  | "system";

export interface NotificationRecord {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPreferences {
  channels: Record<string, { email: boolean; inApp: boolean }>;
  marketingEmails: boolean;
}

const DEFAULT_CHANNELS: NotificationPreferences["channels"] = {
  follow: { email: false, inApp: true },
  like: { email: false, inApp: true },
  comment: { email: true, inApp: true },
  sale: { email: true, inApp: true },
  payout_approved: { email: true, inApp: true },
  payout_rejected: { email: true, inApp: true },
  new_chapter: { email: false, inApp: true },
  collaboration: { email: true, inApp: true },
  system: { email: true, inApp: true },
};

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string | null;
  data?: Record<string, unknown>;
}

/**
 * Creates a notification respecting the user's preferences.
 * Returns the created record if inApp is enabled, null otherwise.
 * Email sending is delegated to email.service (next batch).
 */
export async function createNotification(
  input: CreateNotificationInput,
): Promise<NotificationRecord | null> {
  const prefs = await getNotificationPreferences(input.userId);
  const channel = prefs.channels[input.type];

  if (!channel?.inApp) {
    logger.debug(
      { userId: input.userId, type: input.type },
      "Notification skipped (inApp disabled)",
    );
    return null;
  }

  const row = await prisma.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body ?? null,
      data: (input.data ?? {}) as never,
    },
  });

  logger.info({ userId: input.userId, type: input.type, id: row.id }, "Notification created");
  return mapRecord(row);
}

/** Convenience helpers for common notification types. */
export async function notifyFollow(
  follower: { username: string; name: string | null },
  targetUserId: string,
): Promise<void> {
  await createNotification({
    userId: targetUserId,
    type: "follow",
    title: `${follower.name ?? follower.username} followed you`,
    body: null,
    data: { followerUsername: follower.username },
  });
}

export async function notifySale(
  orderNumber: string,
  amountCents: number,
  currencyCode: string,
  sellerId: string,
): Promise<void> {
  await createNotification({
    userId: sellerId,
    type: "sale",
    title: `New sale: ${orderNumber}`,
    body: `${(amountCents / 100).toFixed(2)} ${currencyCode}`,
    data: { orderNumber, amountCents, currencyCode },
  });
}

export async function notifyPayoutApproved(
  payoutId: string,
  amountCents: number,
  currencyCode: string,
  userId: string,
): Promise<void> {
  await createNotification({
    userId,
    type: "payout_approved",
    title: "Payout approved",
    body: `${(amountCents / 100).toFixed(2)} ${currencyCode} is being processed`,
    data: { payoutId, amountCents, currencyCode },
  });
}

export async function notifyPayoutRejected(
  payoutId: string,
  reason: string | null,
  userId: string,
): Promise<void> {
  await createNotification({
    userId,
    type: "payout_rejected",
    title: "Payout rejected",
    body: reason ?? "Contact support for details",
    data: { payoutId },
  });
}

export interface ListNotificationsQuery extends PaginationQuery {
  unreadOnly?: boolean;
  type?: NotificationType;
}

export async function listNotifications(
  userId: string,
  query: ListNotificationsQuery,
): Promise<Paginated<NotificationRecord>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const where = {
    userId,
    ...(query.unreadOnly ? { readAt: null } : {}),
    ...(query.type ? { type: query.type } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
    }),
    prisma.notification.count({ where }),
  ]);

  return paginatedResult(rows.map(mapRecord), total, page, pageSize);
}

export async function markRead(userId: string, id: string): Promise<void> {
  const result = await prisma.notification.updateMany({
    where: { id, userId, readAt: null },
    data: { readAt: new Date() },
  });
  if (result.count === 0) throw notFound("Notification not found");
}

export async function markAllRead(userId: string): Promise<number> {
  const result = await prisma.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });
  return result.count;
}

export async function getUnreadCount(userId: string): Promise<number> {
  return prisma.notification.count({ where: { userId, readAt: null } });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function mapRecord(row: {
  id: string;
  type: string;
  title: string;
  body: string | null;
  data: unknown;
  readAt: Date | null;
  createdAt: Date;
}): NotificationRecord {
  return {
    id: row.id,
    type: row.type as NotificationType,
    title: row.title,
    body: row.body,
    data: asRecord(row.data),
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  const row = await prisma.notificationPreference.findUnique({ where: { userId } });
  if (!row) {
    return { channels: DEFAULT_CHANNELS, marketingEmails: false };
  }
  const stored = asRecord(row.channels);
  const channels = { ...DEFAULT_CHANNELS };
  for (const [key, value] of Object.entries(stored)) {
    if (value && typeof value === "object") {
      const v = value as { email?: boolean; inApp?: boolean };
      channels[key] = {
        email: typeof v.email === "boolean" ? v.email : (DEFAULT_CHANNELS[key]?.email ?? false),
        inApp: typeof v.inApp === "boolean" ? v.inApp : (DEFAULT_CHANNELS[key]?.inApp ?? true),
      };
    }
  }
  return { channels, marketingEmails: row.marketingEmails };
}

export async function updateNotificationPreferences(
  userId: string,
  input: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  const current = await getNotificationPreferences(userId);

  const channels: NotificationPreferences["channels"] = { ...current.channels };
  if (input.channels) {
    for (const [key, value] of Object.entries(input.channels)) {
      if (value && typeof value === "object") {
        channels[key] = {
          email:
            typeof value.email === "boolean"
              ? value.email
              : (current.channels[key]?.email ?? false),
          inApp:
            typeof value.inApp === "boolean" ? value.inApp : (current.channels[key]?.inApp ?? true),
        };
      }
    }
  }

  const marketingEmails =
    typeof input.marketingEmails === "boolean" ? input.marketingEmails : current.marketingEmails;

  await prisma.notificationPreference.upsert({
    where: { userId },
    update: { channels: channels as never, marketingEmails },
    create: { userId, channels: channels as never, marketingEmails },
  });

  return { channels, marketingEmails };
}

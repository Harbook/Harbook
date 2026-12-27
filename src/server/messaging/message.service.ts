import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createLogger } from "@/server/core/logger";
import { messagingRepository, type MessageRecord } from "@/server/messaging/messaging.repository";
import { createNotification } from "@/server/notifications/notification.service";
import { hasPermission } from "@/config/permissions";
import type { Paginated, PaginationQuery } from "@/types/api.types";

const logger = createLogger("message-service");

export interface MessageView {
  id: string;
  conversationId: string;
  body: string;
  createdAt: string;
  senderId: string;
  mine: boolean;
  attachments: unknown[];
  editedAt: string | null;
  replyTo: {
    id: string;
    body: string;
    senderUsername: string;
    senderName: string | null;
  } | null;
  reactions: Array<{ emoji: string; count: number; mine: boolean }>;
  sender: { id: string; username: string; name: string | null; avatarUrl: string | null };
}

/**
 * CHANGE (db-load): fire-and-forget realtime fanout.
 *
 * Every mutation now announces itself on the conversation's Pusher channel.
 * Clients react to the event instead of polling for changes, which is BOTH
 * faster (instant, not "within 5s") and dramatically cheaper — an idle chat
 * generates zero database traffic and lets the Neon compute auto-suspend.
 *
 * Never awaited by the caller's critical path and never throws: realtime is an
 * optimisation, the database write is already the source of truth.
 */
async function pushConversation(
  conversationId: string,
  event: string,
  data: unknown,
): Promise<void> {
  if (!process.env.PUSHER_APP_ID || !process.env.PUSHER_SECRET) return;
  try {
    const { pusherServer } = await import("@/server/calls/pusher.server");
    await pusherServer.trigger(`private-conversation-${conversationId}`, event, data);
  } catch (err) {
    logger.warn({ err, conversationId, event }, "Conversation push failed");
  }
}

/** Same, on a user's private channel — used to refresh the conversation list. */
async function pushUser(userId: string, event: string, data: unknown): Promise<void> {
  if (!process.env.PUSHER_APP_ID || !process.env.PUSHER_SECRET) return;
  try {
    const { pusherServer } = await import("@/server/calls/pusher.server");
    await pusherServer.trigger(`private-user-${userId}`, event, data);
  } catch (err) {
    logger.warn({ err, userId, event }, "User push failed");
  }
}

function mapMessage(row: MessageRecord, viewerId: string): MessageView {
  const reactionGroups = new Map<string, { count: number; mine: boolean }>();
  for (const r of row.reactions ?? []) {
    const prev = reactionGroups.get(r.emoji) ?? { count: 0, mine: false };
    reactionGroups.set(r.emoji, {
      count: prev.count + 1,
      mine: prev.mine || r.userId === viewerId,
    });
  }

  return {
    id: row.id,
    conversationId: row.conversationId,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    senderId: row.senderId,
    mine: row.senderId === viewerId,
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    editedAt: row.editedAt?.toISOString() ?? null,
    replyTo: row.replyTo
      ? {
          id: row.replyTo.id,
          body: row.replyTo.body,
          senderUsername: row.replyTo.sender.username,
          senderName: row.replyTo.sender.name,
        }
      : null,
    reactions: Array.from(reactionGroups.entries()).map(([emoji, v]) => ({
      emoji,
      count: v.count,
      mine: v.mine,
    })),
    sender: row.sender,
  };
}

/**
 * Returns messages newest-first from the database, then reverses them so the
 * client renders chronological order (oldest at top, newest at bottom).
 *
 * CHANGE (db-load): the read cursor is only advanced when there is actually
 * something new to mark. The old version ran an UPDATE on EVERY poll (every
 * 5 seconds per open thread) even when nothing had arrived — pure write
 * amplification that kept the database awake and generated WAL for nothing.
 * The decision is made from rows we already fetched, so it costs zero extra
 * queries. Read receipts behave identically.
 */
export async function listMessages(
  conversationId: string,
  userId: string,
  query: PaginationQuery,
): Promise<Paginated<MessageView>> {
  const participant = await messagingRepository.findParticipant(conversationId, userId);
  if (!participant) throw forbidden();

  const { page, pageSize, skip, take } = getPagination(query);
  const [rows, total] = await Promise.all([
    messagingRepository.listMessages(conversationId, skip, take),
    messagingRepository.countMessages(conversationId),
  ]);

  // Rows are newest-first: the first non-own row is the newest incoming one.
  const newestIncoming = rows.find((row) => row.senderId !== userId);
  const hasUnseen =
    newestIncoming !== undefined &&
    (participant.lastReadAt === null ||
      newestIncoming.createdAt > participant.lastReadAt);

  if (hasUnseen) {
    await messagingRepository.markRead(conversationId, userId);
    // Let the sender's client flip ✓ → ✓✓ immediately.
    void pushConversation(conversationId, "conversation:read", {
      conversationId,
      by: userId,
      readAt: new Date().toISOString(),
    });
  }

  const chronological = [...rows].reverse().map((row) => mapMessage(row, userId));
  return paginatedResult(chronological, total, page, pageSize);
}

export async function sendMessage(
  conversationId: string,
  userId: string,
  body: string,
  attachments?: unknown[],
  replyToId?: string | null,
): Promise<MessageView> {
  const trimmed = body.trim();
  if (!trimmed && (!attachments || attachments.length === 0)) {
    throw badRequest("Message cannot be empty", { field: "body" });
  }
  if (trimmed.length > 4000) throw badRequest("Message is too long", { field: "body" });

  const participant = await messagingRepository.findParticipant(conversationId, userId);
  if (!participant) throw forbidden();

  if (replyToId) {
    const target = await messagingRepository.findMessage(replyToId);
    if (!target || target.conversationId !== conversationId) {
      throw badRequest("Reply target not found in this conversation", {
        field: "replyToId",
      });
    }
  }

  const message = await messagingRepository.createMessage(
    conversationId,
    userId,
    trimmed,
    attachments,
    replyToId ?? null,
  );
  await messagingRepository.touchConversation(conversationId);
  await messagingRepository.markRead(conversationId, userId);

  const conversation = await messagingRepository.findConversation(conversationId);
  const sender = conversation?.participants.find((p) => p.userId === userId)?.user;
  const recipient = conversation?.participants.find((p) => p.userId !== userId)?.user;

  // CHANGE (db-load): announce the new message so open threads render it
  // instantly and closed lists refresh their badge — no polling required.
  void pushConversation(conversationId, "message:new", {
    conversationId,
    messageId: message.id,
    senderId: userId,
    createdAt: message.createdAt,
  });

  if (recipient && sender) {
    void pushUser(recipient.id, "conversation:updated", {
      conversationId,
      lastMessageAt: message.createdAt,
      senderId: userId,
    });

    await createNotification({
      userId: recipient.id,
      type: "message",
      title: `${sender.name ?? sender.username} sent you a message`,
      body: trimmed.slice(0, 140),
      data: {
        kind: "message",
        conversationId,
        senderUsername: sender.username,
      },
    }).catch((error) => logger.warn({ err: error }, "Message notification failed"));
  }

  logger.info({ conversationId, messageId: message.id }, "Message sent");
  return mapMessage(message, userId);
}

export async function updateMessage(
  messageId: string,
  viewerId: string,
  newBody: string,
): Promise<MessageView> {
  const trimmed = newBody.trim();
  if (!trimmed) throw badRequest("Message cannot be empty", { field: "body" });
  if (trimmed.length > 4000) throw badRequest("Message is too long", { field: "body" });

  const message = await messagingRepository.findMessage(messageId);
  if (!message) throw notFound("Message not found");
  if (message.senderId !== viewerId) throw forbidden();
  if (message.deletedAt) throw badRequest("Cannot edit a deleted message");

  const participant = await messagingRepository.findParticipant(message.conversationId, viewerId);
  if (!participant) throw forbidden();

  const { prisma } = await import("@/server/database/prisma");
  const { messageSelect } = await import("@/server/messaging/messaging.repository");
  const updated = await prisma.message.update({
    where: { id: messageId },
    data: { body: trimmed, editedAt: new Date() },
    select: messageSelect,
  });

  void pushConversation(message.conversationId, "message:updated", {
    conversationId: message.conversationId,
    messageId,
  });

  logger.info({ messageId, actor: viewerId }, "Message edited");
  return mapMessage(updated, viewerId);
}

export async function reactToMessage(
  messageId: string,
  userId: string,
  emoji: string,
): Promise<void> {
  const message = await messagingRepository.findMessage(messageId);
  if (!message) throw notFound("Message not found");
  if (message.deletedAt) throw badRequest("Cannot react to a deleted message");

  const participant = await messagingRepository.findParticipant(message.conversationId, userId);
  if (!participant) throw forbidden();

  const { prisma } = await import("@/server/database/prisma");
  await prisma.messageReaction.upsert({
    where: { messageId_userId: { messageId, userId } },
    update: { emoji },
    create: { messageId, userId, emoji },
  });

  void pushConversation(message.conversationId, "message:updated", {
    conversationId: message.conversationId,
    messageId,
  });

  logger.debug({ messageId, userId, emoji }, "Message reaction set");
}

export async function unreactToMessage(
  messageId: string,
  userId: string,
): Promise<void> {
  const message = await messagingRepository.findMessage(messageId);
  if (!message) throw notFound("Message not found");

  const participant = await messagingRepository.findParticipant(message.conversationId, userId);
  if (!participant) throw forbidden();

  const { prisma } = await import("@/server/database/prisma");
  await prisma.messageReaction.deleteMany({
    where: { messageId, userId },
  });

  void pushConversation(message.conversationId, "message:updated", {
    conversationId: message.conversationId,
    messageId,
  });

  logger.debug({ messageId, userId }, "Message reaction removed");
}

export async function deleteMessage(
  messageId: string,
  viewer: { userId: string; permissions: string[] },
): Promise<void> {
  const message = await messagingRepository.findMessage(messageId);
  if (!message) throw notFound("Message not found");

  if (message.senderId !== viewer.userId && !hasPermission(viewer.permissions, "admin:content")) {
    throw forbidden();
  }

  await messagingRepository.softDeleteMessage(messageId);

  void pushConversation(message.conversationId, "message:updated", {
    conversationId: message.conversationId,
    messageId,
  });

  logger.info({ messageId, actor: viewer.userId }, "Message deleted");
}
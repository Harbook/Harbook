import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createLogger } from "@/server/core/logger";
import { messagingRepository, type MessageRecord } from "@/server/messaging/messaging.repository";
import { assertParticipant } from "@/server/messaging/conversation.service";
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
  sender: { id: string; username: string; name: string | null; avatarUrl: string | null };
}

function mapMessage(row: MessageRecord, viewerId: string): MessageView {
  return {
    id: row.id,
    conversationId: row.conversationId,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    senderId: row.senderId,
    mine: row.senderId === viewerId,
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    sender: row.sender,
  };
}

/**
 * Returns messages newest-first from the database, then reverses them so the
 * client renders chronological order (oldest at top, newest at bottom).
 * Also marks the conversation as read for the viewer.
 */
export async function listMessages(
  conversationId: string,
  userId: string,
  query: PaginationQuery,
): Promise<Paginated<MessageView>> {
  await assertParticipant(conversationId, userId);

  const { page, pageSize, skip, take } = getPagination(query);
  const [rows, total] = await Promise.all([
    messagingRepository.listMessages(conversationId, skip, take),
    messagingRepository.countMessages(conversationId),
  ]);

  await messagingRepository.markRead(conversationId, userId);

  const chronological = [...rows].reverse().map((row) => mapMessage(row, userId));
  return paginatedResult(chronological, total, page, pageSize);
}

export async function sendMessage(
  conversationId: string,
  userId: string,
  body: string,
): Promise<MessageView> {
  const trimmed = body.trim();
  if (!trimmed) throw badRequest("Message cannot be empty", { field: "body" });
  if (trimmed.length > 4000) throw badRequest("Message is too long", { field: "body" });

  await assertParticipant(conversationId, userId);

  const message = await messagingRepository.createMessage(conversationId, userId, trimmed);
  await messagingRepository.touchConversation(conversationId);
  await messagingRepository.markRead(conversationId, userId);

  // Notify the other participant (respects their notification preferences).
  const conversation = await messagingRepository.findConversation(conversationId);
  const sender = conversation?.participants.find((p) => p.userId === userId)?.user;
  const recipient = conversation?.participants.find((p) => p.userId !== userId)?.user;

  if (recipient && sender) {
    await createNotification({
      userId: recipient.id,
      type: "system",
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
  logger.info({ messageId, actor: viewer.userId }, "Message deleted");
}

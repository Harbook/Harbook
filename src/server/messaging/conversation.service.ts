import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createLogger } from "@/server/core/logger";
import {
  messagingRepository,
  type ConversationRecord,
} from "@/server/messaging/messaging.repository";
import type { Paginated, PaginationQuery } from "@/types/api.types";

const logger = createLogger("conversation-service");

export interface ConversationParticipantView {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface ConversationSummary {
  id: string;
  other: ConversationParticipantView | null;
  participants: ConversationParticipantView[];
  lastMessage: { body: string; createdAt: string; senderId: string } | null;
  unreadCount: number;
  muted: boolean;
  lastMessageAt: string;
  createdAt: string;
  /**
   * CHANGE (read-receipts): the OTHER participant's read cursor (ISO). Only
   * populated by getConversation (thread detail) — list responses omit it.
   * The thread compares it against each own message's createdAt to render
   * ✓ (sent) vs ✓✓ (seen), reusing the existing lastReadAt column — no migration.
   */
  otherLastReadAt?: string | null;
}

function mapConversation(
  record: ConversationRecord,
  viewerId: string,
  unreadCount: number,
  muted: boolean,
): ConversationSummary {
  const participants = record.participants.map((p) => p.user);
  const other = participants.find((p) => p.id !== viewerId) ?? participants[0] ?? null;
  const last = record.messages[0] ?? null;

  return {
    id: record.id,
    other,
    participants,
    lastMessage: last
      ? { body: last.body, createdAt: last.createdAt.toISOString(), senderId: last.senderId }
      : null,
    unreadCount,
    muted,
    lastMessageAt: record.lastMessageAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
  };
}

export async function listConversations(
  userId: string,
  query: PaginationQuery,
): Promise<Paginated<ConversationSummary>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const [rows, total] = await Promise.all([
    messagingRepository.listConversations(userId, skip, take),
    messagingRepository.countConversations(userId),
  ]);

  const items = await Promise.all(
    rows.map(async (row) => {
      const mine = row.participants.find((p) => p.userId === userId);
      const unread = await messagingRepository.countUnread(
        row.id,
        userId,
        mine?.lastReadAt ?? null,
      );
      return mapConversation(row, userId, unread, mine?.muted ?? false);
    }),
  );

  return paginatedResult(items, total, page, pageSize);
}

export async function getConversation(
  conversationId: string,
  userId: string,
): Promise<ConversationSummary> {
  const record = await messagingRepository.findConversation(conversationId);
  if (!record) throw notFound("Conversation not found");
  const mine = record.participants.find((p) => p.userId === userId);
  if (!mine) throw forbidden();

  const unread = await messagingRepository.countUnread(record.id, userId, mine.lastReadAt);

  // CHANGE (read-receipts): the include already loads full participant rows,
  // so the other side's lastReadAt is available without an extra query.
  // listMessages marks the VIEWER's cursor on every poll (~5s), which means
  // the other client sees ✓✓ within one poll cycle of opening the thread.
  const otherParticipant = record.participants.find((p) => p.userId !== userId);
  return {
    ...mapConversation(record, userId, unread, mine.muted),
    otherLastReadAt: otherParticipant?.lastReadAt?.toISOString() ?? null,
  };
}

export interface StartConversationInput {
  recipientId?: string;
  username?: string;
}

/** Finds the existing direct conversation or creates a new one. */
export async function startConversation(
  userId: string,
  input: StartConversationInput,
): Promise<ConversationSummary> {
  if (!input.recipientId && !input.username) {
    throw badRequest("Provide recipientId or username", { field: "recipientId" });
  }

  const recipient = input.recipientId
    ? await messagingRepository.findActiveUser(input.recipientId)
    : await messagingRepository.findUserByUsername(input.username!.trim().toLowerCase());

  if (!recipient || recipient.status !== "ACTIVE") throw notFound("User not found");
  if (recipient.id === userId) throw badRequest("You cannot message yourself");

  const existing = await messagingRepository.findDirectConversation(userId, recipient.id);
  if (existing) {
    const mine = existing.participants.find((p) => p.userId === userId);
    const unread = await messagingRepository.countUnread(
      existing.id,
      userId,
      mine?.lastReadAt ?? null,
    );
    return mapConversation(existing, userId, unread, mine?.muted ?? false);
  }

  const created = await messagingRepository.createDirectConversation(userId, recipient.id);
  logger.info(
    { conversationId: created.id, userId, recipientId: recipient.id },
    "Conversation started",
  );
  return mapConversation(created, userId, 0, false);
}

export async function assertParticipant(conversationId: string, userId: string): Promise<void> {
  const participant = await messagingRepository.findParticipant(conversationId, userId);
  if (!participant) throw forbidden();
}

export async function setMuted(
  conversationId: string,
  userId: string,
  muted: boolean,
): Promise<{ muted: boolean }> {
  await assertParticipant(conversationId, userId);
  const { prisma } = await import("@/server/database/prisma");
  await prisma.conversationParticipant.update({
    where: { conversationId_userId: { conversationId, userId } },
    data: { muted },
  });
  return { muted };
}

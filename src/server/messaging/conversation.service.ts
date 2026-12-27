import { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createLogger } from "@/server/core/logger";
import { messagingRepository, type ConversationRecord } from "@/server/messaging/messaging.repository";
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

/**
 * CHANGE (db-load): ONE query for every unread badge instead of one per row.
 *
 * Before: listConversations awaited countUnread() inside a Promise.all over
 * every conversation — a classic N+1. With 50 conversations that was 52 round
 * trips EVERY poll (15s), which kept the Neon compute permanently awake and
 * burned the monthly CU-hour allowance.
 *
 * Now: a single statement joins each conversation to the viewer's own
 * participant row, so the per-conversation `lastReadAt` cutoff is applied
 * inside SQL. Exact same numbers, one round trip. Uses the existing
 * Message(conversationId, createdAt) index.
 */
async function unreadCountsFor(
  userId: string,
  conversationIds: string[],
): Promise<Map<string, number>> {
  if (conversationIds.length === 0) return new Map();

  const rows = await prisma.$queryRaw<Array<{ conversationId: string; unread: number }>>`
    SELECT m."conversationId" AS "conversationId",
           COUNT(*)::int      AS "unread"
    FROM "Message" m
    JOIN "ConversationParticipant" p
      ON p."conversationId" = m."conversationId"
    WHERE p."userId" = ${userId}
      AND m."conversationId" IN (${Prisma.join(conversationIds)})
      AND m."deletedAt" IS NULL
      AND m."senderId" <> ${userId}
      AND (p."lastReadAt" IS NULL OR m."createdAt" > p."lastReadAt")
    GROUP BY m."conversationId"
  `;

  return new Map(rows.map((r) => [r.conversationId, Number(r.unread)]));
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

  // CHANGE (db-load): 3 queries total (list + count + unread) regardless of
  // how many conversations the user has. Previously 2 + N.
  const unreadByConversation = await unreadCountsFor(
    userId,
    rows.map((r) => r.id),
  );

  const items = rows.map((row) => {
    const mine = row.participants.find((p) => p.userId === userId);
    return mapConversation(
      row,
      userId,
      unreadByConversation.get(row.id) ?? 0,
      mine?.muted ?? false,
    );
  });

  return paginatedResult(items, total, page, pageSize);
}

export async function getConversation(conversationId: string, userId: string): Promise<ConversationSummary> {
  const record = await messagingRepository.findConversation(conversationId);
  if (!record) throw notFound("Conversation not found");
  const mine = record.participants.find((p) => p.userId === userId);
  if (!mine) throw forbidden();

  const unread = await messagingRepository.countUnread(record.id, userId, mine.lastReadAt);

  // CHANGE (read-receipts): the include already loads full participant rows,
  // so the other side's lastReadAt is available without an extra query.
  const otherParticipant = record.participants.find((p) => p.userId !== userId);
  return {
    ...mapConversation(record, userId, unread, mine.muted),
    otherLastReadAt: otherParticipant?.lastReadAt?.toISOString() ?? null,
  };
}

/**
 * CHANGE (db-load): cheap change-detection probe for the messenger.
 *
 * Returns only the fields that can CHANGE (last message time, the partner's
 * read cursor, unread badge, mute) for a batch of conversations in ONE round
 * trip. The client compares this fingerprint against what it already has and
 * refetches a full thread ONLY when something actually moved — instead of
 * pulling 100 messages + counts every few seconds.
 *
 * Membership is enforced by the JOIN on the viewer's participant row: ids the
 * caller does not belong to simply do not come back.
 */
export interface ConversationSyncEntry {
  lastMessageAt: string;
  otherLastReadAt: string | null;
  unreadCount: number;
  muted: boolean;
}

export async function getConversationsSync(
  userId: string,
  conversationIds: string[],
): Promise<Record<string, ConversationSyncEntry>> {
  if (conversationIds.length === 0) return {};

  const rows = await prisma.$queryRaw<
    Array<{
      conversationId: string;
      lastMessageAt: Date;
      otherLastReadAt: Date | null;
      muted: boolean;
      unread: number;
    }>
  >`
    SELECT c."id"             AS "conversationId",
           c."lastMessageAt"  AS "lastMessageAt",
           o."lastReadAt"     AS "otherLastReadAt",
           me."muted"         AS "muted",
           COALESCE(u.unread, 0)::int AS "unread"
    FROM "Conversation" c
    JOIN "ConversationParticipant" me
      ON me."conversationId" = c."id" AND me."userId" = ${userId}
    LEFT JOIN "ConversationParticipant" o
      ON o."conversationId" = c."id" AND o."userId" <> ${userId}
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS unread
      FROM "Message" m
      WHERE m."conversationId" = c."id"
        AND m."deletedAt" IS NULL
        AND m."senderId" <> ${userId}
        AND (me."lastReadAt" IS NULL OR m."createdAt" > me."lastReadAt")
    ) u ON TRUE
    WHERE c."id" IN (${Prisma.join(conversationIds)})
  `;

  const result: Record<string, ConversationSyncEntry> = {};
  for (const row of rows) {
    result[row.conversationId] = {
      lastMessageAt: row.lastMessageAt.toISOString(),
      otherLastReadAt: row.otherLastReadAt?.toISOString() ?? null,
      unreadCount: Number(row.unread),
      muted: row.muted,
    };
  }
  return result;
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
    const unread = await messagingRepository.countUnread(existing.id, userId, mine?.lastReadAt ?? null);
    return mapConversation(existing, userId, unread, mine?.muted ?? false);
  }

  const created = await messagingRepository.createDirectConversation(userId, recipient.id);
  logger.info({ conversationId: created.id, userId, recipientId: recipient.id }, "Conversation started");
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
  await prisma.conversationParticipant.update({
    where: { conversationId_userId: { conversationId, userId } },
    data: { muted },
  });
  return { muted };
}
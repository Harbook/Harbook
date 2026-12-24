import { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";

export const participantUserSelect = {
  id: true,
  username: true,
  name: true,
  avatarUrl: true,
} as const;

export const conversationInclude = {
  participants: {
    include: { user: { select: participantUserSelect } },
  },
  messages: {
    where: { deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 1,
    select: { id: true, body: true, createdAt: true, senderId: true },
  },
} satisfies Prisma.ConversationInclude;

export type ConversationRecord = Prisma.ConversationGetPayload<{
  include: typeof conversationInclude;
}>;

export const messageSelect = {
  id: true,
  conversationId: true,
  senderId: true,
  body: true,
  attachments: true,
  replyToId: true,
  editedAt: true,
  createdAt: true,
  deletedAt: true,
  sender: { select: participantUserSelect },
  replyTo: {
    select: {
      id: true,
      body: true,
      sender: { select: { username: true, name: true } },
    },
  },
  reactions: {
    select: { emoji: true, userId: true },
  },
} satisfies Prisma.MessageSelect;

export type MessageRecord = Prisma.MessageGetPayload<{ select: typeof messageSelect }>;

export const messagingRepository = {
  listConversations(userId: string, skip: number, take: number): Promise<ConversationRecord[]> {
    return prisma.conversation.findMany({
      where: { participants: { some: { userId } } },
      skip,
      take,
      orderBy: { lastMessageAt: "desc" },
      include: conversationInclude,
    });
  },

  countConversations(userId: string) {
    return prisma.conversation.count({ where: { participants: { some: { userId } } } });
  },

  findConversation(id: string): Promise<ConversationRecord | null> {
    return prisma.conversation.findUnique({ where: { id }, include: conversationInclude });
  },

  /** Direct (two-person) conversation between the given users, if it exists. */
  async findDirectConversation(userA: string, userB: string): Promise<ConversationRecord | null> {
    const rows = await prisma.conversation.findMany({
      where: {
        AND: [
          { participants: { some: { userId: userA } } },
          { participants: { some: { userId: userB } } },
        ],
      },
      include: conversationInclude,
      take: 10,
    });
    return rows.find((row) => row.participants.length === 2) ?? null;
  },

  createDirectConversation(userA: string, userB: string): Promise<ConversationRecord> {
    return prisma.conversation.create({
      data: {
        participants: {
          create: [{ userId: userA }, { userId: userB }],
        },
      },
      include: conversationInclude,
    });
  },

  findParticipant(conversationId: string, userId: string) {
    return prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: { id: true, lastReadAt: true, muted: true },
    });
  },

  markRead(conversationId: string, userId: string) {
    return prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { lastReadAt: new Date() },
    });
  },

  countUnread(conversationId: string, userId: string, since: Date | null) {
    return prisma.message.count({
      where: {
        conversationId,
        deletedAt: null,
        senderId: { not: userId },
        ...(since ? { createdAt: { gt: since } } : {}),
      },
    });
  },

  listMessages(conversationId: string, skip: number, take: number): Promise<MessageRecord[]> {
    return prisma.message.findMany({
      where: { conversationId, deletedAt: null },
      skip,
      take,
      orderBy: { createdAt: "desc" },
      select: messageSelect,
    });
  },

  countMessages(conversationId: string) {
    return prisma.message.count({ where: { conversationId, deletedAt: null } });
  },

  createMessage(
    conversationId: string,
    senderId: string,
    body: string,
    attachments?: unknown[],
    replyToId?: string | null,
  ): Promise<MessageRecord> {
    return prisma.message.create({
      data: {
        conversationId,
        senderId,
        body,
        ...(attachments !== undefined && { attachments: attachments as never }),
        ...(replyToId && { replyToId }),
      },
      select: messageSelect,
    });
  },

  touchConversation(conversationId: string) {
    return prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: new Date() },
    });
  },

  findMessage(id: string) {
    return prisma.message.findUnique({
      where: { id },
      select: { id: true, senderId: true, conversationId: true, deletedAt: true },
    });
  },

  softDeleteMessage(id: string) {
    return prisma.message.update({ where: { id }, data: { deletedAt: new Date() } });
  },

  findActiveUser(id: string) {
    return prisma.user.findUnique({
      where: { id },
      select: { id: true, username: true, name: true, avatarUrl: true, status: true },
    });
  },

  findUserByUsername(username: string) {
    return prisma.user.findUnique({
      where: { username },
      select: { id: true, username: true, name: true, avatarUrl: true, status: true },
    });
  },
};

import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, paginationQuerySchema);
    const { page, pageSize, skip, take } = getPagination(query);

    const [rows, total] = await Promise.all([
      prisma.conversation.findMany({
        where: { participants: { some: { userId: auth!.userId } } },
        skip,
        take,
        orderBy: { lastMessageAt: "desc" },
        include: {
          participants: {
            include: {
              user: { select: { id: true, username: true, name: true, avatarUrl: true } },
            },
          },
          messages: {
            where: { deletedAt: null },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: {
              id: true,
              body: true,
              createdAt: true,
              senderId: true,
              sender: { select: { username: true, name: true } },
            },
          },
        },
      }),
      prisma.conversation.count({
        where: { participants: { some: { userId: auth!.userId } } },
      }),
    ]);

    const items = await Promise.all(
      rows.map(async (row) => {
        const participant = row.participants.find((p) => p.userId === auth!.userId);
        const other = row.participants.find((p) => p.userId !== auth!.userId);
        const lastMessage = row.messages[0] ?? null;

        const unreadCount = participant?.lastReadAt
          ? await prisma.message.count({
              where: {
                conversationId: row.id,
                deletedAt: null,
                senderId: { not: auth!.userId },
                createdAt: { gt: participant.lastReadAt },
              },
            })
          : await prisma.message.count({
              where: {
                conversationId: row.id,
                deletedAt: null,
                senderId: { not: auth!.userId },
              },
            });

        return {
          id: row.id,
          other: other
            ? {
                id: other.user.id,
                username: other.user.username,
                name: other.user.name,
                avatarUrl: other.user.avatarUrl,
              }
            : null,
          lastMessage: lastMessage
            ? {
                id: lastMessage.id,
                body: lastMessage.body,
                createdAt: lastMessage.createdAt.toISOString(),
                senderUsername: lastMessage.sender.username,
                senderName: lastMessage.sender.name,
                mine: lastMessage.senderId === auth!.userId,
              }
            : null,
          unreadCount,
          muted: participant?.muted ?? false,
          lastMessageAt: row.lastMessageAt.toISOString(),
          createdAt: row.createdAt.toISOString(),
        };
      }),
    );

    return paginated(items, paginatedResult(items, total, page, pageSize).meta);
  },
  { auth: true },
);

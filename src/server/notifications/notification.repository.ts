import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export interface NotificationRow {
  id: string;
  type: string;
  title: string;
  body: string | null;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function mapRow(row: Prisma.NotificationGetPayload<Record<string, never>>): NotificationRow {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    data: asRecord(row.data),
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export const notificationRepository = {
  async list(
    userId: string,
    query: PaginationQuery & { unreadOnly?: boolean; type?: string },
  ): Promise<Paginated<NotificationRow>> {
    const { page, pageSize, skip, take } = getPagination(query);
    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(query.unreadOnly ? { readAt: null } : {}),
      ...(query.type ? { type: query.type } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.notification.findMany({ where, skip, take, orderBy: { createdAt: "desc" } }),
      prisma.notification.count({ where }),
    ]);

    return paginatedResult(rows.map(mapRow), total, page, pageSize);
  },

  async countUnread(userId: string): Promise<number> {
    return prisma.notification.count({ where: { userId, readAt: null } });
  },

  async markRead(userId: string, notificationId: string): Promise<boolean> {
    const result = await prisma.notification.updateMany({
      where: { id: notificationId, userId, readAt: null },
      data: { readAt: new Date() },
    });
    return result.count > 0;
  },

  async markAllRead(userId: string): Promise<number> {
    const result = await prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return result.count;
  },

  async create(data: {
    userId: string;
    type: string;
    title: string;
    body?: string | null;
    data?: Record<string, unknown>;
  }): Promise<NotificationRow> {
    const row = await prisma.notification.create({
      data: {
        userId: data.userId,
        type: data.type,
        title: data.title,
        body: data.body ?? null,
        data: (data.data ?? {}) as never,
      },
    });
    return mapRow(row);
  },
};

import type { TargetType } from "@prisma/client";
import { prisma } from "@/server/database/prisma";

/**
 * Shared data-access helpers for social features (likes, bookmarks).
 * Keeps the individual service files focused on business logic.
 */
export const socialRepository = {
  async isLiked(userId: string, targetType: TargetType, targetId: string): Promise<boolean> {
    const row = await prisma.like.findUnique({
      where: { userId_targetType_targetId: { userId, targetType, targetId } },
      select: { id: true },
    });
    return row !== null;
  },

  async isBookmarked(userId: string, targetType: TargetType, targetId: string): Promise<boolean> {
    const row = await prisma.bookmark.findUnique({
      where: { userId_targetType_targetId: { userId, targetType, targetId } },
      select: { id: true },
    });
    return row !== null;
  },

  async getLikeCounts(targetType: TargetType, targetIds: string[]): Promise<Map<string, number>> {
    const rows = await prisma.like.groupBy({
      by: ["targetId"],
      where: { targetType, targetId: { in: targetIds } },
      _count: { _all: true },
    });
    const map = new Map<string, number>();
    for (const row of rows) map.set(row.targetId, row._count._all);
    return map;
  },

  async getBookmarkCounts(
    targetType: TargetType,
    targetIds: string[],
  ): Promise<Map<string, number>> {
    const rows = await prisma.bookmark.groupBy({
      by: ["targetId"],
      where: { targetType, targetId: { in: targetIds } },
      _count: { _all: true },
    });
    const map = new Map<string, number>();
    for (const row of rows) map.set(row.targetId, row._count._all);
    return map;
  },
};

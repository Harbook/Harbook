import { prisma } from "@/server/database/prisma";
import { getPagination } from "@/server/core/pagination";
import type { PaginationQuery } from "@/types/api.types";

export interface BotAnalytics {
  totalReviews: number;
  totalMerges: number;
  totalFailures: number;
  averageReviewTime: number;
  successRate: number;
  recentActivity: Array<{
    date: string;
    reviews: number;
    merges: number;
    failures: number;
  }>;
}

export interface BotLogEntry {
  id: string;
  action: string;
  prNumber: number | null;
  status: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export async function getBotAnalytics(days: number = 30): Promise<BotAnalytics> {
  const since = new Date(Date.now() - days * 86_400_000);

  const [totalReviews, totalMerges, totalFailures, recentLogs] = await Promise.all([
    prisma.botLog.count({
      where: { action: "PR_REVIEW", createdAt: { gte: since } },
    }),
    prisma.botLog.count({
      where: { action: "AUTO_MERGE", status: "COMPLETED", createdAt: { gte: since } },
    }),
    prisma.botLog.count({
      where: { action: "AUTO_MERGE", status: "FAILED", createdAt: { gte: since } },
    }),
    prisma.botLog.findMany({
      where: { createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);

  const averageReviewTime =
    totalReviews > 0
      ? recentLogs
          .filter((log) => log.action === "PR_REVIEW")
          .reduce((acc: number, log) => {
            const metadata = log.metadata as { duration?: number };
            return acc + (metadata?.duration || 0);
          }, 0) / totalReviews
      : 0;

  const successRate = totalReviews > 0 ? ((totalReviews - totalFailures) / totalReviews) * 100 : 0;

  const activityMap = new Map<string, { reviews: number; merges: number; failures: number }>();
  for (let i = 0; i < days; i++) {
    const date = new Date(Date.now() - (days - i - 1) * 86_400_000);
    const key = date.toISOString().split("T")[0]!;
    activityMap.set(key, { reviews: 0, merges: 0, failures: 0 });
  }

  for (const log of recentLogs) {
    const key = log.createdAt.toISOString().split("T")[0]!;
    const bucket = activityMap.get(key);
    if (bucket) {
      if (log.action === "PR_REVIEW") bucket.reviews++;
      else if (log.action === "AUTO_MERGE" && log.status === "COMPLETED") bucket.merges++;
      else if (log.action === "AUTO_MERGE" && log.status === "FAILED") bucket.failures++;
    }
  }

  const recentActivity = Array.from(activityMap.entries()).map(([date, data]) => ({
    date,
    ...data,
  }));

  return {
    totalReviews,
    totalMerges,
    totalFailures,
    averageReviewTime,
    successRate,
    recentActivity,
  };
}

export async function getBotLogs(query: PaginationQuery & { action?: string; status?: string }) {
  const { page, pageSize, skip, take } = getPagination(query);

  const where = {
    ...(query.action ? { action: query.action } : {}),
    ...(query.status ? { status: query.status } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.botLog.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
    }),
    prisma.botLog.count({ where }),
  ]);

  const items: BotLogEntry[] = rows.map((row) => ({
    id: row.id,
    action: row.action,
    prNumber: row.prNumber,
    status: row.status,
    metadata: (row.metadata ?? {}) as Record<string, unknown>,
    createdAt: row.createdAt.toISOString(),
  }));

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasNext = page < totalPages;
  const hasPrev = page > 1;

  return {
    items,
    meta: {
      page,
      pageSize,
      total,
      totalPages,
      hasNext,
      hasPrev,
    },
  };
}

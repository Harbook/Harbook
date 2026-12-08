import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseQuery, z } from "@/server/core/validation";
import {
  getAuthorStats,
  getTopContent,
} from "@/server/analytics/author-analytics.service";
import {
  getRevenueSummary,
  getRevenueTimeSeries,
} from "@/server/analytics/revenue-analytics.service";

const querySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
  sort: z.enum(["views", "likes", "revenue"]).default("views"),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);
    const days = query.days ?? 30;
    const sort = query.sort;

    const [stats, topContent, revenueSummary, revenueTimeSeries] = await Promise.all([
      getAuthorStats(auth!.userId),
      getTopContent(auth!.userId, { page: 1, pageSize: 10, sort }),
      getRevenueSummary(auth!.userId, days),
      getRevenueTimeSeries(auth!.userId, days),
    ]);

    // Views time series.
    const since = new Date(Date.now() - days * 86_400_000);
    const views = await prisma.pageView.findMany({
      where: {
        userId: auth!.userId,
        targetType: { in: ["ARTICLE", "BOOK", "CHAPTER"] },
        createdAt: { gte: since },
      },
      select: { createdAt: true },
    });

    const buckets = new Map<string, number>();
    for (let i = 0; i < days; i++) {
      const date = new Date(Date.now() - (days - i - 1) * 86_400_000);
      const key = date.toISOString().split("T")[0]!;
      buckets.set(key, 0);
    }

    for (const view of views) {
      const key = view.createdAt.toISOString().split("T")[0]!;
      const current = buckets.get(key) ?? 0;
      buckets.set(key, current + 1);
    }

    const viewsTimeSeries = Array.from(buckets.entries()).map(([date, viewsCount]) => ({
      date,
      views: viewsCount,
    }));

    return ok({
      stats,
      revenueTimeSeries,
      viewsTimeSeries,
      topContent,
      revenueSummary,
    });
  },
  { auth: true },
);
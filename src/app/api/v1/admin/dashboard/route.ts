import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { getBotConfig } from "@/server/bot/bot-config.service";

export const GET = withApi(
  async () => {
    const last7Days = new Date(Date.now() - 7 * 86_400_000);
    const last30Days = new Date(Date.now() - 30 * 86_400_000);

    const [
      totalUsers,
      totalAuthors,
      totalArticles,
      totalBooks,
      totalOrders,
      pendingPayouts,
      openReports,
      openDmcaCases,
      recentOrders,
      recentUsers,
      revenueAgg,
      botConfig,
    ] = await Promise.all([
      prisma.user.count({ where: { status: { not: "DELETED" } } }),
      prisma.user.count({
        where: {
          status: "ACTIVE",
          OR: [
            { articles: { some: { status: "PUBLISHED" } } },
            { books: { some: { status: "PUBLISHED" } } },
          ],
        },
      }),
      prisma.article.count(),
      prisma.book.count(),
      prisma.order.count(),
      prisma.payout.count({ where: { status: { in: ["REQUESTED", "APPROVED"] } } }),
      prisma.report.count({ where: { status: "OPEN" } }),
      prisma.dmcaCase.count({ where: { status: { in: ["RECEIVED", "UNDER_REVIEW"] } } }),
      prisma.order.count({ where: { createdAt: { gte: last7Days }, status: "PAID" } }),
      prisma.user.count({ where: { createdAt: { gte: last7Days }, status: { not: "DELETED" } } }),
      prisma.order.aggregate({
        where: { status: "PAID", paidAt: { gte: last7Days } },
        _sum: { amountCents: true, platformFeeCents: true },
      }),
      getBotConfig(),
    ]);

    const orders = await prisma.order.findMany({
      where: { status: "PAID", paidAt: { gte: last30Days } },
      select: { paidAt: true, amountCents: true },
    });

    const buckets = new Map<string, { revenue: number; orders: number }>();
    for (let i = 0; i < 30; i++) {
      const date = new Date(Date.now() - (29 - i) * 86_400_000);
      const key = date.toISOString().split("T")[0]!;
      buckets.set(key, { revenue: 0, orders: 0 });
    }
    for (const order of orders) {
      if (!order.paidAt) continue;
      const key = order.paidAt.toISOString().split("T")[0]!;
      const bucket = buckets.get(key);
      if (bucket) {
        bucket.revenue += order.amountCents;
        bucket.orders += 1;
      }
    }

    const revenueTimeSeries = Array.from(buckets.entries()).map(([date, data]) => ({
      date,
      revenue: data.revenue,
      orders: data.orders,
    }));

    return ok({
      stats: {
        totalUsers,
        totalAuthors,
        totalArticles,
        totalBooks,
        totalOrders,
        pendingPayouts,
        openReports,
        openDmcaCases,
        last7Days: {
          orders: recentOrders,
          newUsers: recentUsers,
          grossRevenueCents: revenueAgg._sum.amountCents ?? 0,
          platformFeesCents: revenueAgg._sum.platformFeeCents ?? 0,
        },
        revenueTimeSeries,
      },
      bot: {
        name: botConfig.name,
        enabled: botConfig.enabled,
        avatarUrl: botConfig.avatarUrl,
        autoReview: botConfig.autoReviewEnabled,
        autoMerge: botConfig.autoMergeEnabled,
      },
    });
  },
  { auth: true, permissions: ["admin:access"] },
);

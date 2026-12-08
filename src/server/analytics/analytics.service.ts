import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("analytics");

/**
 * Cross-cutting analytics service.
 *
 * Used by the admin dashboard and the global stats header. Combines data
 * from articles, books, orders and users without exposing raw rows to the
 * caller — every method returns a well-shaped summary.
 */

export interface GlobalStats {
  totalUsers: number;
  activeAuthors: number;
  totalArticles: number;
  totalBooks: number;
  totalOrders: number;
  grossRevenueCents: number;
  platformFeesCents: number;
  pendingPayouts: number;
  openReports: number;
  openDmcaCases: number;
}

export interface Last7DaysStats {
  newOrders: number;
  newUsers: number;
  grossRevenueCents: number;
  platformFeesCents: number;
}

export async function getGlobalStats(): Promise<GlobalStats> {
  const [
    totalUsers,
    activeAuthors,
    totalArticles,
    totalBooks,
    totalOrders,
    pendingPayouts,
    openReports,
    openDmcaCases,
    revenueAgg,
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
    prisma.article.count({ where: { status: "PUBLISHED" } }),
    prisma.book.count({ where: { status: "PUBLISHED" } }),
    prisma.order.count({ where: { status: "PAID" } }),
    prisma.payout.count({ where: { status: { in: ["REQUESTED", "APPROVED"] } } }),
    prisma.report.count({ where: { status: "OPEN" } }),
    prisma.dmcaCase.count({ where: { status: { in: ["RECEIVED", "UNDER_REVIEW"] } } }),
    prisma.order.aggregate({
      where: { status: "PAID" },
      _sum: { amountCents: true, platformFeeCents: true },
    }),
  ]);

  return {
    totalUsers,
    activeAuthors,
    totalArticles,
    totalBooks,
    totalOrders,
    grossRevenueCents: revenueAgg._sum.amountCents ?? 0,
    platformFeesCents: revenueAgg._sum.platformFeeCents ?? 0,
    pendingPayouts,
    openReports,
    openDmcaCases,
  };
}

export async function getLast7DaysStats(): Promise<Last7DaysStats> {
  const since = new Date(Date.now() - 7 * 86_400_000);

  const [newOrders, newUsers, revenueAgg] = await Promise.all([
    prisma.order.count({ where: { createdAt: { gte: since }, status: "PAID" } }),
    prisma.user.count({ where: { createdAt: { gte: since }, status: { not: "DELETED" } } }),
    prisma.order.aggregate({
      where: { status: "PAID", paidAt: { gte: since } },
      _sum: { amountCents: true, platformFeeCents: true },
    }),
  ]);

  return {
    newOrders,
    newUsers,
    grossRevenueCents: revenueAgg._sum.amountCents ?? 0,
    platformFeesCents: revenueAgg._sum.platformFeeCents ?? 0,
  };
}

/** Top-N most viewed articles across the platform. */
export async function getTopArticles(limit = 10) {
  return prisma.article.findMany({
    where: { status: "PUBLISHED", access: "FREE" },
    orderBy: { viewCount: "desc" },
    take: limit,
    select: {
      id: true,
      slug: true,
      title: true,
      excerpt: true,
      coverImageUrl: true,
      viewCount: true,
      author: { select: { username: true, name: true, avatarUrl: true } },
    },
  });
}

/** Top-N best-selling products. */
export async function getTopSellers(limit = 10) {
  return prisma.product.findMany({
    where: { status: "ACTIVE" },
    orderBy: { salesCount: "desc" },
    take: limit,
    include: {
      seller: { select: { username: true, name: true, avatarUrl: true } },
    },
  });
}

export async function getRevenueTimeSeries(days: number) {
  const since = new Date(Date.now() - days * 86_400_000);
  const orders = await prisma.order.findMany({
    where: { status: "PAID", paidAt: { gte: since } },
    select: { paidAt: true, amountCents: true },
    orderBy: { paidAt: "asc" },
  });

  const buckets = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    const date = new Date(Date.now() - (days - i - 1) * 86_400_000);
    buckets.set(date.toISOString().split("T")[0]!, 0);
  }

  for (const order of orders) {
    if (!order.paidAt) continue;
    const key = order.paidAt.toISOString().split("T")[0]!;
    buckets.set(key, (buckets.get(key) ?? 0) + order.amountCents);
  }

  return Array.from(buckets.entries()).map(([date, revenue]) => ({ date, revenue }));
}

logger.debug("Analytics service initialised");

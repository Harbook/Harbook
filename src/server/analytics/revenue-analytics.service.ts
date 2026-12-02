import { prisma } from "@/server/database/prisma";

export interface RevenueSummary {
  totalRevenue: number;
  totalOrders: number;
  totalRefunds: number;
  platformFees: number;
  currencyCode: string;
}

export interface RevenueTimeSeries {
  date: string;
  revenue: number;
  orders: number;
}

export async function getRevenueSummary(
  sellerId: string,
  days = 30,
): Promise<RevenueSummary> {
  const since = new Date(Date.now() - days * 86_400_000);

  const [orders, refunds] = await Promise.all([
    prisma.order.aggregate({
      where: { sellerId, status: "PAID", paidAt: { gte: since } },
      _sum: { sellerNetCents: true, platformFeeCents: true },
      _count: true,
    }),
    prisma.order.aggregate({
      where: { sellerId, status: "REFUNDED", refundedAt: { gte: since } },
      _sum: { refundAmountCents: true },
    }),
  ]);

  return {
    totalRevenue: orders._sum.sellerNetCents ?? 0,
    totalOrders: orders._count,
    totalRefunds: refunds._sum.refundAmountCents ?? 0,
    platformFees: orders._sum.platformFeeCents ?? 0,
    currencyCode: "USD",
  };
}

export async function getRevenueTimeSeries(
  sellerId: string,
  days = 30,
): Promise<RevenueTimeSeries[]> {
  const since = new Date(Date.now() - days * 86_400_000);

  const orders = await prisma.order.findMany({
    where: { sellerId, status: "PAID", paidAt: { gte: since } },
    select: { paidAt: true, sellerNetCents: true },
    orderBy: { paidAt: "asc" },
  });

  const buckets = new Map<string, { revenue: number; orders: number }>();
  for (let i = 0; i < days; i++) {
    const date = new Date(Date.now() - (days - i - 1) * 86_400_000);
    const key = date.toISOString().split("T")[0]!;
    buckets.set(key, { revenue: 0, orders: 0 });
  }

  for (const order of orders) {
    if (!order.paidAt) continue;
    const key = order.paidAt.toISOString().split("T")[0]!;
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.revenue += order.sellerNetCents;
      bucket.orders += 1;
    }
  }

  return Array.from(buckets.entries()).map(([date, data]) => ({
    date,
    revenue: data.revenue,
    orders: data.orders,
  }));
}
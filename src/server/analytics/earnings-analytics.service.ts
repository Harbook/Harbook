import { prisma } from "@/server/database/prisma";

export interface EarningsSummary {
  totalRevenueCents: number;
  totalFeesCents: number;
  totalNetCents: number;
  totalOrders: number;
  totalRefundsCents: number;
  currencyCode: string;
}

export interface EarningsTimeSeriesPoint {
  date: string;
  grossCents: number;
  feesCents: number;
  netCents: number;
  orders: number;
}

export interface TopSellerContent {
  id: string;
  type: "ARTICLE" | "BOOK";
  title: string;
  slug: string;
  ordersCount: number;
  grossCents: number;
  netCents: number;
  currencyCode: string;
}

export async function getEarningsSummary(sellerId: string, days: number): Promise<EarningsSummary> {
  const since = new Date(Date.now() - days * 86_400_000);

  const [paid, refunded] = await Promise.all([
    prisma.order.aggregate({
      where: { sellerId, status: "PAID", paidAt: { gte: since } },
      _sum: { amountCents: true, platformFeeCents: true, sellerNetCents: true },
      _count: true,
    }),
    prisma.order.aggregate({
      where: { sellerId, status: "REFUNDED", refundedAt: { gte: since } },
      _sum: { refundAmountCents: true },
    }),
  ]);

  const currencyCode = "USD";

  return {
    totalRevenueCents: paid._sum.sellerNetCents ?? 0,
    totalFeesCents: paid._sum.platformFeeCents ?? 0,
    totalNetCents: paid._sum.sellerNetCents ?? 0,
    totalOrders: paid._count,
    totalRefundsCents: refunded._sum.refundAmountCents ?? 0,
    currencyCode,
  };
}

export async function getEarningsTimeSeries(
  sellerId: string,
  days: number,
): Promise<EarningsTimeSeriesPoint[]> {
  const since = new Date(Date.now() - days * 86_400_000);

  const orders = await prisma.order.findMany({
    where: { sellerId, status: "PAID", paidAt: { gte: since } },
    select: { paidAt: true, amountCents: true, platformFeeCents: true, sellerNetCents: true },
  });

  const buckets = new Map<
    string,
    { grossCents: number; feesCents: number; netCents: number; orders: number }
  >();
  for (let i = 0; i < days; i++) {
    const date = new Date(Date.now() - (days - i - 1) * 86_400_000);
    const key = date.toISOString().split("T")[0]!;
    buckets.set(key, { grossCents: 0, feesCents: 0, netCents: 0, orders: 0 });
  }

  for (const order of orders) {
    if (!order.paidAt) continue;
    const key = order.paidAt.toISOString().split("T")[0]!;
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.grossCents += order.amountCents;
      bucket.feesCents += order.platformFeeCents;
      bucket.netCents += order.sellerNetCents;
      bucket.orders += 1;
    }
  }

  return Array.from(buckets.entries()).map(([date, data]) => ({
    date,
    ...data,
  }));
}

export async function getTopSellerContent(
  sellerId: string,
  limit: number,
): Promise<TopSellerContent[]> {
  const orders = await prisma.order.groupBy({
    by: ["productId"],
    where: { sellerId, status: "PAID" },
    _count: true,
    _sum: { amountCents: true, sellerNetCents: true },
    orderBy: { _sum: { sellerNetCents: "desc" } },
    take: limit,
  });

  const productIds = orders.map((order) => order.productId);
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    include: {
      article: { select: { id: true, slug: true, title: true } },
      book: { select: { id: true, slug: true, title: true } },
    },
  });

  const productMap = new Map(products.map((p) => [p.id, p]));

  return orders
    .map((order) => {
      const product = productMap.get(order.productId);
      if (!product) return null;
      const target = product.article ?? product.book;
      if (!target) return null;

      return {
        id: target.id,
        type: product.articleId ? "ARTICLE" : "BOOK",
        title: target.title,
        slug: target.slug,
        ordersCount: order._count,
        grossCents: order._sum.amountCents ?? 0,
        netCents: order._sum.sellerNetCents ?? 0,
        currencyCode: product.currencyCode,
      } satisfies TopSellerContent;
    })
    .filter((item): item is TopSellerContent => item !== null);
}

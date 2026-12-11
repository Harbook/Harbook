import { prisma } from "@/server/database/prisma";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export interface AuthorStats {
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalRevenue: number;
  articleCount: number;
  bookCount: number;
  followerCount: number;
}

export interface TopContent {
  id: string;
  title: string;
  type: "ARTICLE" | "BOOK";
  views: number;
  likes: number;
  revenue: number;
  publishedAt: string | null;
}

export async function getAuthorStats(authorId: string): Promise<AuthorStats> {
  const [articles, books, followers, orders] = await Promise.all([
    prisma.article.aggregate({
      where: { authorId, status: "PUBLISHED" },
      _sum: { viewCount: true, likeCount: true, commentCount: true },
      _count: true,
    }),
    prisma.book.aggregate({
      where: { authorId, status: "PUBLISHED" },
      _sum: { viewCount: true, likeCount: true, commentCount: true },
      _count: true,
    }),
    prisma.follow.count({ where: { followingId: authorId } }),
    prisma.order.aggregate({
      where: { sellerId: authorId, status: "PAID" },
      _sum: { sellerNetCents: true },
    }),
  ]);

  return {
    totalViews: (articles._sum.viewCount ?? 0) + (books._sum.viewCount ?? 0),
    totalLikes: (articles._sum.likeCount ?? 0) + (books._sum.likeCount ?? 0),
    totalComments: (articles._sum.commentCount ?? 0) + (books._sum.commentCount ?? 0),
    totalRevenue: orders._sum.sellerNetCents ?? 0,
    articleCount: articles._count,
    bookCount: books._count,
    followerCount: followers,
  };
}

export async function getTopContent(
  authorId: string,
  query: PaginationQuery & { sort?: "views" | "likes" | "revenue" },
): Promise<Paginated<TopContent>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const articles = await prisma.article.findMany({
    where: { authorId, status: "PUBLISHED" },
    select: {
      id: true,
      title: true,
      viewCount: true,
      likeCount: true,
      publishedAt: true,
    },
    orderBy: query.sort === "likes" ? { likeCount: "desc" } : { viewCount: "desc" },
    take,
  });

  const books = await prisma.book.findMany({
    where: { authorId, status: "PUBLISHED" },
    select: {
      id: true,
      title: true,
      viewCount: true,
      likeCount: true,
      publishedAt: true,
    },
    orderBy: query.sort === "likes" ? { likeCount: "desc" } : { viewCount: "desc" },
    take,
  });

  const combined: TopContent[] = [
    ...articles.map((a) => ({
      id: a.id,
      title: a.title,
      type: "ARTICLE" as const,
      views: a.viewCount,
      likes: a.likeCount,
      revenue: 0,
      publishedAt: a.publishedAt?.toISOString() ?? null,
    })),
    ...books.map((b) => ({
      id: b.id,
      title: b.title,
      type: "BOOK" as const,
      views: b.viewCount,
      likes: b.likeCount,
      revenue: 0,
      publishedAt: b.publishedAt?.toISOString() ?? null,
    })),
  ];

  if (query.sort === "revenue") {
    const revenues = await prisma.order.groupBy({
      by: ["productId"],
      where: { sellerId: authorId, status: "PAID" },
      _sum: { sellerNetCents: true },
    });
    const revenueMap = new Map<string, number>();
    for (const r of revenues) {
      const product = await prisma.product.findUnique({
        where: { id: r.productId },
        select: { articleId: true, bookId: true },
      });
      if (product?.articleId) revenueMap.set(product.articleId, r._sum.sellerNetCents ?? 0);
      if (product?.bookId) revenueMap.set(product.bookId, r._sum.sellerNetCents ?? 0);
    }
    for (const item of combined) {
      item.revenue = revenueMap.get(item.id) ?? 0;
    }
    combined.sort((a, b) => b.revenue - a.revenue);
  }

  const paginated = combined.slice(skip, skip + take);
  return paginatedResult(paginated, combined.length, page, pageSize);
}

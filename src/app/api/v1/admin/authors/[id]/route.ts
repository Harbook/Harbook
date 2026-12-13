import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { listAdminAuthors } from "@/server/admin/authors.service";
import { notFound } from "@/server/core/errors";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { params }) => {
    const { id } = parseParams(params, idParamSchema);
    const result = await listAdminAuthors({
      page: 1,
      pageSize: 1,
      q: undefined,
      hasPublished: undefined,
    });
    const author = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        username: true,
        name: true,
        avatarUrl: true,
        bio: true,
        status: true,
        createdAt: true,
        role: { select: { key: true } },
        _count: {
          select: {
            followers: true,
            articles: { where: { status: "PUBLISHED" } },
            books: { where: { status: "PUBLISHED" } },
          },
        },
      },
    });
    if (!author) throw notFound("Author not found");

    const [articleViews, bookViews, revenueAgg] = await Promise.all([
      prisma.article.aggregate({
        where: { authorId: id, status: "PUBLISHED" },
        _sum: { viewCount: true, likeCount: true, commentCount: true },
      }),
      prisma.book.aggregate({
        where: { authorId: id, status: "PUBLISHED" },
        _sum: { viewCount: true, likeCount: true, commentCount: true },
      }),
      prisma.order.aggregate({
        where: { sellerId: id, status: "PAID" },
        _sum: { sellerNetCents: true, platformFeeCents: true },
      }),
    ]);

    return ok({
      author: {
        ...author,
        roleKey: author.role.key,
        articleCount: author._count.articles,
        bookCount: author._count.books,
        followerCount: author._count.followers,
        totalViews: (articleViews._sum.viewCount ?? 0) + (bookViews._sum.viewCount ?? 0),
        totalLikes: (articleViews._sum.likeCount ?? 0) + (bookViews._sum.likeCount ?? 0),
        totalComments: (articleViews._sum.commentCount ?? 0) + (bookViews._sum.commentCount ?? 0),
        totalRevenueCents: revenueAgg._sum.sellerNetCents ?? 0,
        totalPlatformFeesCents: revenueAgg._sum.platformFeeCents ?? 0,
        joinedAt: author.createdAt.toISOString(),
      },
    });
  },
  { auth: true, permissions: ["admin:users"] },
);

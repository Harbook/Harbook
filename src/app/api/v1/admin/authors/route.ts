import type { NextRequest } from "next/server";
import { Prisma, UserStatus, ContentStatus } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination, paginatedResult } from "@/server/core/pagination";

const querySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  status: z.enum(["ACTIVE", "PENDING", "SUSPENDED", "BANNED"]).optional(),
  hasPublished: z.coerce.boolean().optional(),
  sort: z.enum(["recent", "popular", "revenue"]).default("recent"),
});

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, querySchema);
    const { page, pageSize, skip, take } = getPagination(query);

    const where: Prisma.UserWhereInput = {
      status: query.status ?? { not: UserStatus.DELETED },
      ...(query.hasPublished
        ? {
            OR: [
              { articles: { some: { status: ContentStatus.PUBLISHED } } },
              { books: { some: { status: ContentStatus.PUBLISHED } } },
            ],
          }
        : {}),
      ...(query.q
        ? {
            OR: [
              { username: { contains: query.q, mode: "insensitive" as const } },
              { name: { contains: query.q, mode: "insensitive" as const } },
              { email: { contains: query.q, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: query.sort === "recent" ? { createdAt: "desc" } : { createdAt: "asc" },
        select: {
          id: true,
          username: true,
          name: true,
          email: true,
          avatarUrl: true,
          bio: true,
          status: true,
          createdAt: true,
          role: { select: { key: true, name: true } },
          _count: {
            select: {
              followers: true,
              articles: { where: { status: ContentStatus.PUBLISHED } },
              books: { where: { status: ContentStatus.PUBLISHED } },
            },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    const authorIds = rows.map((r) => r.id);
    const revenues =
      authorIds.length > 0
        ? await prisma.order.groupBy({
            by: ["sellerId"],
            where: { sellerId: { in: authorIds }, status: "PAID" },
            _sum: { sellerNetCents: true },
          })
        : [];
    const revenueMap = new Map(revenues.map((r) => [r.sellerId, r._sum.sellerNetCents ?? 0]));

    const items = rows.map((row) => ({
      id: row.id,
      username: row.username,
      name: row.name,
      email: row.email,
      avatarUrl: row.avatarUrl,
      bio: row.bio,
      status: row.status,
      roleKey: row.role.key,
      roleName: row.role.name,
      articleCount: row._count.articles,
      bookCount: row._count.books,
      followerCount: row._count.followers,
      totalRevenueCents: revenueMap.get(row.id) ?? 0,
      joinedAt: row.createdAt.toISOString(),
    }));

    if (query.sort === "popular") {
      items.sort((a, b) => b.followerCount - a.followerCount);
    } else if (query.sort === "revenue") {
      items.sort((a, b) => b.totalRevenueCents - a.totalRevenueCents);
    }

    return paginated(items, paginatedResult(items, total, page, pageSize).meta);
  },
  { auth: true, permissions: ["admin:users"] },
);

import { Prisma, UserStatus, ContentStatus } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export interface AuthorSummary {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  bio: string | null;
  status: string;
  roleKey: string;
  articleCount: number;
  bookCount: number;
  followerCount: number;
  totalViews: number;
  totalRevenueCents: number;
  joinedAt: string;
}

export interface AdminAuthorsQuery extends PaginationQuery {
  q?: string;
  status?: string;
  hasPublished?: boolean;
}

function asUserStatus(value: string | undefined): UserStatus | undefined {
  if (!value) return undefined;
  return (Object.values(UserStatus) as string[]).includes(value)
    ? (value as UserStatus)
    : undefined;
}

export async function listAdminAuthors(
  query: AdminAuthorsQuery,
): Promise<Paginated<AuthorSummary>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const status = asUserStatus(query.status);

  const where: Prisma.UserWhereInput = {
    ...(status ? { status } : { status: { not: UserStatus.DELETED } }),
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
      orderBy: { createdAt: "desc" },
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
            articles: { where: { status: ContentStatus.PUBLISHED } },
            books: { where: { status: ContentStatus.PUBLISHED } },
          },
        },
        articles: {
          where: { status: ContentStatus.PUBLISHED },
          select: { viewCount: true },
        },
        books: {
          where: { status: ContentStatus.PUBLISHED },
          select: { viewCount: true },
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

  const items: AuthorSummary[] = rows.map((row) => ({
    id: row.id,
    username: row.username,
    name: row.name,
    avatarUrl: row.avatarUrl,
    bio: row.bio,
    status: row.status,
    roleKey: row.role.key,
    articleCount: row._count.articles,
    bookCount: row._count.books,
    followerCount: row._count.followers,
    totalViews:
      row.articles.reduce((sum, a) => sum + a.viewCount, 0) +
      row.books.reduce((sum, b) => sum + b.viewCount, 0),
    totalRevenueCents: revenueMap.get(row.id) ?? 0,
    joinedAt: row.createdAt.toISOString(),
  }));

  return paginatedResult(items, total, page, pageSize);
}

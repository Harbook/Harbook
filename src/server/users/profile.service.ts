import { prisma } from "@/server/database/prisma";
import { notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { Paginated, PaginationQuery } from "@/types/api.types";

/** Public, read-only author profiles (no private fields ever exposed). */

export interface PublicProfile {
  id: string;
  username: string;
  name: string | null;
  bio: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  memberSince: string;
  stats: { articles: number; books: number; followers: number; following: number };
  isFollowing: boolean;
}

export interface PublicAuthorCard {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  bio: string | null;
  stats: { articles: number; books: number; followers: number };
}

export async function getPublicProfile(
  username: string,
  viewerId?: string,
): Promise<PublicProfile> {
  const user = await prisma.user.findUnique({
    where: { username },
    select: {
      id: true,
      username: true,
      name: true,
      bio: true,
      avatarUrl: true,
      coverUrl: true,
      status: true,
      createdAt: true,
      _count: { select: { followers: true, following: true } },
    },
  });

  if (!user || user.status !== "ACTIVE") throw notFound("Author not found");

  const [articles, books, follow] = await Promise.all([
    prisma.article.count({ where: { authorId: user.id, status: "PUBLISHED" } }),
    prisma.book.count({ where: { authorId: user.id, status: "PUBLISHED" } }),
    viewerId
      ? prisma.follow.findUnique({
          where: { followerId_followingId: { followerId: viewerId, followingId: user.id } },
          select: { id: true },
        })
      : Promise.resolve(null),
  ]);

  return {
    id: user.id,
    username: user.username,
    name: user.name,
    bio: user.bio,
    avatarUrl: user.avatarUrl,
    coverUrl: user.coverUrl,
    memberSince: user.createdAt.toISOString(),
    stats: {
      articles,
      books,
      followers: user._count.followers,
      following: user._count.following,
    },
    isFollowing: follow !== null,
  };
}

export async function listPublicAuthors(
  query: PaginationQuery & { q?: string },
): Promise<Paginated<PublicAuthorCard>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const where = {
    status: "ACTIVE" as const,
    OR: [
      { articles: { some: { status: "PUBLISHED" as const } } },
      { books: { some: { status: "PUBLISHED" as const } } },
    ],
    ...(query.q
      ? {
          AND: [
            {
              OR: [
                { username: { contains: query.q, mode: "insensitive" as const } },
                { name: { contains: query.q, mode: "insensitive" as const } },
              ],
            },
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
        _count: {
          select: {
            followers: true,
            articles: { where: { status: "PUBLISHED" } },
            books: { where: { status: "PUBLISHED" } },
          },
        },
      },
    }),
    prisma.user.count({ where }),
  ]);

  return paginatedResult(
    rows.map((row) => ({
      id: row.id,
      username: row.username,
      name: row.name,
      avatarUrl: row.avatarUrl,
      bio: row.bio,
      stats: {
        articles: row._count.articles,
        books: row._count.books,
        followers: row._count.followers,
      },
    })),
    total,
    page,
    pageSize,
  );
}

export async function getAuthorByUsername(
  username: string,
  viewerId?: string,
): Promise<Awaited<ReturnType<typeof getPublicProfile>>> {
  return getPublicProfile(username, viewerId);
}

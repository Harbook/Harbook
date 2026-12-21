import { cache } from "react";
import { PostVisibility, type Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { Paginated, PaginationQuery } from "@/types/api.types";

/** Public, read-only author profiles (no private fields ever exposed). */

export interface AuthorStats {
  articles: number;
  books: number;
  posts: number;
  followers: number;
  following: number;
  /** Total likes received across published articles, books and visible posts. */
  likes: number;
  views: number;
  comments: number;
}

export interface PublicProfile {
  id: string;
  username: string;
  name: string | null;
  bio: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  memberSince: string;
  stats: AuthorStats;
  isFollowing: boolean;
}

export interface PublicAuthorCard {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  bio: string | null;
  stats: { articles: number; books: number; posts: number; followers: number };
}

/** Unified card shape for the article and book tabs on a profile. */
export interface AuthorContentCard {
  id: string;
  title: string;
  slug: string;
  coverImageUrl: string | null;
  publishedAt: string | null;
  wordCount: number;
  likeCount: number;
  commentCount: number;
  viewCount: number;
  access: string;
  priceCents: number;
  currencyCode: string;
  chapterCount: number | null;
}

/**
 * Post visibility rules for a profile viewer:
 * - the owner sees everything,
 * - a follower sees PUBLIC and FOLLOWERS posts,
 * - anyone else sees PUBLIC posts only.
 * Soft-deleted posts are always excluded.
 */
function postWhereFor(
  authorId: string,
  isOwner: boolean,
  isFollower: boolean,
): Prisma.PostWhereInput {
  if (isOwner) return { authorId, deletedAt: null };
  return {
    authorId,
    deletedAt: null,
    visibility: isFollower ? { not: PostVisibility.PRIVATE } : PostVisibility.PUBLIC,
  };
}

/**
 * Wrapped in React cache so generateMetadata and the page share one round trip
 * per request.
 */
export const getPublicProfile = cache(
  async (username: string, viewerId?: string): Promise<PublicProfile> => {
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

    const isOwner = viewerId === user.id;
    const follow =
      viewerId && !isOwner
        ? await prisma.follow.findUnique({
            where: { followerId_followingId: { followerId: viewerId, followingId: user.id } },
            select: { id: true },
          })
        : null;
    const isFollowing = follow !== null;

    const publishedArticle = { authorId: user.id, status: "PUBLISHED" as const };
    const publishedBook = { authorId: user.id, status: "PUBLISHED" as const };
    const visiblePost = postWhereFor(user.id, isOwner, isFollowing);

    const [articles, books, posts, articleSums, bookSums, postSums] = await Promise.all([
      prisma.article.count({ where: publishedArticle }),
      prisma.book.count({ where: publishedBook }),
      prisma.post.count({ where: visiblePost }),
      prisma.article.aggregate({
        where: publishedArticle,
        _sum: { likeCount: true, viewCount: true, commentCount: true },
      }),
      prisma.book.aggregate({
        where: publishedBook,
        _sum: { likeCount: true, viewCount: true, commentCount: true },
      }),
      prisma.post.aggregate({
        where: visiblePost,
        _sum: { likeCount: true, commentCount: true },
      }),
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
        posts,
        followers: user._count.followers,
        following: user._count.following,
        likes:
          (articleSums._sum.likeCount ?? 0) +
          (bookSums._sum.likeCount ?? 0) +
          (postSums._sum.likeCount ?? 0),
        views: (articleSums._sum.viewCount ?? 0) + (bookSums._sum.viewCount ?? 0),
        comments:
          (articleSums._sum.commentCount ?? 0) +
          (bookSums._sum.commentCount ?? 0) +
          (postSums._sum.commentCount ?? 0),
      },
      isFollowing,
    };
  },
);

/** Published articles of one author, newest first. */
export async function listAuthorArticles(
  authorId: string,
  query: Partial<PaginationQuery>,
): Promise<Paginated<AuthorContentCard>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const where = { authorId, status: "PUBLISHED" as const };

  const [rows, total] = await Promise.all([
    prisma.article.findMany({
      where,
      skip,
      take,
      orderBy: { publishedAt: "desc" },
      select: {
        id: true,
        slug: true,
        title: true,
        coverImageUrl: true,
        publishedAt: true,
        wordCount: true,
        likeCount: true,
        commentCount: true,
        viewCount: true,
        access: true,
        priceCents: true,
        currencyCode: true,
      },
    }),
    prisma.article.count({ where }),
  ]);

  return paginatedResult(
    rows.map((row) => ({
      id: row.id,
      title: row.title,
      slug: row.slug,
      coverImageUrl: row.coverImageUrl,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      wordCount: row.wordCount,
      likeCount: row.likeCount,
      commentCount: row.commentCount,
      viewCount: row.viewCount,
      access: row.access,
      priceCents: row.priceCents,
      currencyCode: row.currencyCode,
      chapterCount: null,
    })),
    total,
    page,
    pageSize,
  );
}

/** Published books of one author, newest first, with published chapter counts. */
export async function listAuthorBooks(
  authorId: string,
  query: Partial<PaginationQuery>,
): Promise<Paginated<AuthorContentCard>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const where = { authorId, status: "PUBLISHED" as const };

  const [rows, total] = await Promise.all([
    prisma.book.findMany({
      where,
      skip,
      take,
      orderBy: { publishedAt: "desc" },
      select: {
        id: true,
        slug: true,
        title: true,
        coverImageUrl: true,
        publishedAt: true,
        wordCount: true,
        likeCount: true,
        commentCount: true,
        viewCount: true,
        access: true,
        priceCents: true,
        currencyCode: true,
        _count: { select: { chapters: { where: { status: "PUBLISHED" } } } },
      },
    }),
    prisma.book.count({ where }),
  ]);

  return paginatedResult(
    rows.map((row) => ({
      id: row.id,
      title: row.title,
      slug: row.slug,
      coverImageUrl: row.coverImageUrl,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      wordCount: row.wordCount,
      likeCount: row.likeCount,
      commentCount: row.commentCount,
      viewCount: row.viewCount,
      access: row.access,
      priceCents: row.priceCents,
      currencyCode: row.currencyCode,
      chapterCount: row._count.chapters,
    })),
    total,
    page,
    pageSize,
  );
}

export async function listPublicAuthors(
  query: PaginationQuery & { q?: string },
): Promise<Paginated<PublicAuthorCard>> {
  const { page, pageSize, skip, take } = getPagination(query);

  // Authors who only publish posts belong in the directory too. Resolved from
  // the Post table so this never depends on a User relation field name.
  const postAuthors = await prisma.post.findMany({
    where: { deletedAt: null, visibility: PostVisibility.PUBLIC },
    select: { authorId: true },
    distinct: ["authorId"],
  });
  const postAuthorIds = postAuthors.map((row) => row.authorId);

  const where: Prisma.UserWhereInput = {
    status: "ACTIVE",
    OR: [
      { articles: { some: { status: "PUBLISHED" } } },
      { books: { some: { status: "PUBLISHED" } } },
      ...(postAuthorIds.length ? [{ id: { in: postAuthorIds } }] : []),
    ],
    ...(query.q
      ? {
          AND: [
            {
              OR: [
                { username: { contains: query.q, mode: "insensitive" } },
                { name: { contains: query.q, mode: "insensitive" } },
              ],
            },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.UserOrderByWithRelationInput =
    query.sort === "followers"
      ? { followers: { _count: "desc" } }
      : query.sort === "name"
        ? { name: "asc" }
        : { createdAt: "desc" };

  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip,
      take,
      orderBy,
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

  // Public post counts for the current page only.
  const ids = rows.map((row) => row.id);
  const postCounts = ids.length
    ? await prisma.post.groupBy({
        by: ["authorId"],
        where: { authorId: { in: ids }, deletedAt: null, visibility: PostVisibility.PUBLIC },
        _count: { _all: true },
      })
    : [];
  const postMap = new Map(postCounts.map((row) => [row.authorId, row._count._all]));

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
        posts: postMap.get(row.id) ?? 0,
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
): Promise<PublicProfile> {
  return getPublicProfile(username, viewerId);
}

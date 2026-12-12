import { prisma } from "@/server/database/prisma";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { getHybridFeed } from "@/server/feed/hybrid-feed.service";
import type { Paginated, PaginationQuery } from "@/types/api.types";
import type { PostView } from "@/server/feed/post.service";

/**
 * Public entry point used by `/feed` and `/api/v1/feed`.
 *
 * Delegates to the hybrid feed service for ranked personal feeds, or returns
 * a plain public timeline when no viewer is signed in.
 */
export async function getFeed(
  viewerId: string | null,
  query: PaginationQuery,
): Promise<Paginated<PostView>> {
  if (viewerId) return getHybridFeed(viewerId, query);

  const { page, pageSize, skip, take } = getPagination(query);
  const where = { visibility: "PUBLIC" as const, deletedAt: null };

  const [rows, total] = await Promise.all([
    prisma.post.findMany({
      where,
      skip,
      take,
      orderBy: { publishedAt: "desc" },
      include: {
        author: { select: { id: true, username: true, name: true, avatarUrl: true } },
        article: { select: { id: true, slug: true, title: true } },
        book: { select: { id: true, slug: true, title: true } },
      },
    }),
    prisma.post.count({ where }),
  ]);

  const items: PostView[] = rows.map((row) => ({
    id: row.id,
    body: row.body,
    media: Array.isArray(row.media) ? row.media : [],
    visibility: row.visibility,
    likeCount: row.likeCount,
    commentCount: row.commentCount,
    shareCount: row.shareCount,
    publishedAt: row.publishedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    author: row.author,
    article: row.article ?? null,
    book: row.book ?? null,
    viewerLiked: false,
  }));

  return paginatedResult(items, total, page, pageSize);
}

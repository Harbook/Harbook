import { prisma } from "@/server/database/prisma";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { rankPosts } from "@/server/feed/feed-ranking.service";
import { createLogger } from "@/server/core/logger";
import { FANOUT_FOLLOWER_LIMIT } from "@/config/constants";
import type { Paginated, PaginationQuery } from "@/types/api.types";
import type { PostView } from "@/server/social/post.service";

const logger = createLogger("feed:hybrid");

const POST_SELECT = {
  id: true,
  authorId: true,
  body: true,
  media: true,
  visibility: true,
  likeCount: true,
  commentCount: true,
  shareCount: true,
  publishedAt: true,
  createdAt: true,
  author: { select: { id: true, username: true, name: true, avatarUrl: true } },
  article: { select: { id: true, slug: true, title: true } },
  book: { select: { id: true, slug: true, title: true } },
} as const;

/**
 * Hybrid feed:
 *
 * 1. Fanned-out posts for accounts with < FANOUT_FOLLOWER_LIMIT followers
 *    live in the `feedItem` table — O(1) per viewer.
 * 2. Posts from "celebrity" authors (follower count >= threshold) are pulled
 *    at query time from `post` and merged with the fanned-out ones.
 * 3. The merged list is ranked per-viewer using affinity + novelty signals.
 */
export async function getHybridFeed(
  viewerId: string,
  query: PaginationQuery,
): Promise<Paginated<PostView>> {
  const { page, pageSize, skip, take } = getPagination(query);

  // Pull more than we need so ranking has a good candidate pool.
  const fetchSize = Math.min(take * 3, 60);

  const [fanoutItems, followingRows] = await Promise.all([
    prisma.feedItem.findMany({
      where: { recipientId: viewerId },
      orderBy: { score: "desc" },
      take: fetchSize,
      include: {
        post: {
          select: POST_SELECT,
        },
      },
    }),
    prisma.follow.findMany({ where: { followerId: viewerId }, select: { followingId: true } }),
  ]);

  const followingIds = followingRows.map((row) => row.followingId);

  // Celebrity pull: authors with >= FANOUT_FOLLOWER_LIMIT followers.
  const celebrityAuthors =
    followingIds.length === 0
      ? []
      : await prisma.user.findMany({
          where: {
            id: { in: followingIds },
            followers: { some: {} }, // ensure relation exists
          },
          select: { id: true, _count: { select: { followers: true } } },
        });

  const celebrityIds = new Set(
    celebrityAuthors.filter((u) => u._count.followers >= FANOUT_FOLLOWER_LIMIT).map((u) => u.id),
  );

  const celebrityPosts =
    celebrityIds.size === 0
      ? []
      : await prisma.post.findMany({
          where: {
            authorId: { in: Array.from(celebrityIds) },
            visibility: { in: ["PUBLIC", "FOLLOWERS"] },
            deletedAt: null,
          },
          orderBy: { publishedAt: "desc" },
          take: fetchSize,
          select: POST_SELECT,
        });

  const fanoutPosts = fanoutItems
    .map((item) => item.post)
    .filter((post): post is NonNullable<typeof post> => post !== null);

  const dedupe = new Map<string, (typeof fanoutPosts)[number]>();
  for (const post of [...fanoutPosts, ...celebrityPosts]) {
    if (!dedupe.has(post.id)) dedupe.set(post.id, post);
  }
  const merged = Array.from(dedupe.values());

  // Build per-reader affinity: log(1 + interactions) for each author.
  const interactions = await prisma.like.groupBy({
    by: ["targetId"],
    where: {
      userId: viewerId,
      targetType: { in: ["ARTICLE", "BOOK", "POST"] },
    },
    _count: true,
  });
  const interactionCounts = new Map<string, number>();
  for (const row of interactions) {
    interactionCounts.set(row.targetId, row._count);
  }

  const affinityByAuthor = new Map<string, number>();
  for (const authorId of followingIds) {
    affinityByAuthor.set(authorId, 1 + Math.log10(1 + (interactionCounts.get(authorId) ?? 0)));
  }

  const recentlySeen = new Set(
    fanoutItems
      .slice(0, 20)
      .map((item) => item.post?.authorId)
      .filter((id): id is string => Boolean(id)),
  );
  const novelAuthors = new Set(followingIds.filter((id) => !recentlySeen.has(id)));

  const ranked = rankPosts(merged, { affinityByAuthor, novelAuthors });

  const viewerLikes =
    ranked.length === 0
      ? new Set<string>()
      : new Set(
          (
            await prisma.like.findMany({
              where: {
                userId: viewerId,
                targetType: "POST",
                targetId: { in: ranked.slice(skip, skip + take).map((post) => post.id) },
              },
              select: { targetId: true },
            })
          ).map((row) => row.targetId),
        );

  const pagePosts = ranked.slice(skip, skip + take);
  const items: PostView[] = pagePosts.map((post) => ({
    id: post.id,
    body: post.body,
    media: Array.isArray(post.media) ? post.media : [],
    visibility: post.visibility,
    likeCount: post.likeCount,
    commentCount: post.commentCount,
    shareCount: post.shareCount,
    publishedAt:
      post.publishedAt instanceof Date
        ? post.publishedAt.toISOString()
        : new Date(post.publishedAt).toISOString(),
    createdAt: post.createdAt.toISOString(),
    author: post.author,
    article: post.article ?? null,
    book: post.book ?? null,
    viewerLiked: viewerLikes.has(post.id),
  }));

  if (items.length === 0) {
    logger.debug({ viewerId, page, pageSize }, "Empty hybrid feed");
  }

  return paginatedResult(items, ranked.length, page, pageSize);
}

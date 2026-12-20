import { PostVisibility, type Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { hasPermission } from "@/config/permissions";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export interface PostView {
  id: string;
  body: string;
  media: unknown[];
  visibility: string;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  publishedAt: string;
  createdAt: string;
  author: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
  };
  article: { id: string; slug: string; title: string } | null;
  book: { id: string; slug: string; title: string } | null;
  viewerLiked: boolean;
}

export interface ListPostsQuery extends PaginationQuery {
  authorId?: string;
  includePrivate?: boolean;
}

const POST_INCLUDE = {
  author: { select: { id: true, username: true, name: true, avatarUrl: true } },
  article: { select: { id: true, slug: true, title: true } },
  book: { select: { id: true, slug: true, title: true } },
} satisfies Prisma.PostInclude;

export async function createPost(
  authorId: string,
  input: {
    body: string;
    visibility?: PostVisibility;
    media?: unknown[];
    articleId?: string | null;
    bookId?: string | null;
  },
): Promise<PostView> {
  if (!input.body.trim() && (!input.media || input.media.length === 0)) {
    throw badRequest("Post cannot be empty", { field: "body" });
  }

  if (input.articleId) {
    const article = await prisma.article.findUnique({ where: { id: input.articleId } });
    if (!article || article.authorId !== authorId) throw forbidden();
  }
  if (input.bookId) {
    const book = await prisma.book.findUnique({ where: { id: input.bookId } });
    if (!book || book.authorId !== authorId) throw forbidden();
  }

  const post = await prisma.post.create({
    data: {
      authorId,
      body: input.body.trim(),
      media: (input.media ?? []) as never,
      visibility: input.visibility ?? PostVisibility.PUBLIC,
      articleId: input.articleId ?? null,
      bookId: input.bookId ?? null,
    },
    include: POST_INCLUDE,
  });

  const followers = await prisma.follow.findMany({
    where: { followingId: authorId },
    select: { followerId: true },
  });

  if (followers.length > 0 && post.visibility !== PostVisibility.PRIVATE) {
    await prisma.feedItem.createMany({
      data: followers.map((follower) => ({
        recipientId: follower.followerId,
        authorId,
        postId: post.id,
        score: Date.now(),
      })),
      skipDuplicates: true,
    });
  }

  return mapPost(post, false);
}

export async function listFeed(
  userId: string,
  query: PaginationQuery,
): Promise<Paginated<PostView>> {
  const { page, pageSize, skip, take } = getPagination(query);

  // Soft-deleted posts must never resurface through a stale feed item, and a
  // post that became private after fan-out must not stay readable.
  const where: Prisma.FeedItemWhereInput = {
    recipientId: userId,
    post: { deletedAt: null, visibility: { not: PostVisibility.PRIVATE } },
  };

  const [rows, total] = await Promise.all([
    prisma.feedItem.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: { post: { include: POST_INCLUDE } },
    }),
    prisma.feedItem.count({ where }),
  ]);

  // Resolve viewer likes separately (polymorphic Like table).
  const postIds = rows.map((row) => row.postId);
  const likes = postIds.length
    ? await prisma.like.findMany({
        where: { userId, targetType: "POST", targetId: { in: postIds } },
        select: { targetId: true },
      })
    : [];
  const likedIds = new Set(likes.map((like) => like.targetId));

  const posts = rows.map((row) => mapPost(row.post, likedIds.has(row.postId)));
  return paginatedResult(posts, total, page, pageSize);
}

export async function listPostsByAuthor(
  authorId: string,
  viewerId: string | null,
  query: ListPostsQuery,
): Promise<Paginated<PostView>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const isOwner = viewerId === authorId;

  // Visibility must match the counters returned by getPublicProfile:
  // owner sees everything, a follower sees PUBLIC + FOLLOWERS, anyone else
  // sees PUBLIC only.
  let visibility: Prisma.PostWhereInput["visibility"];
  if (!isOwner && !query.includePrivate) {
    const follows = viewerId
      ? await prisma.follow.findUnique({
          where: { followerId_followingId: { followerId: viewerId, followingId: authorId } },
          select: { id: true },
        })
      : null;
    visibility = follows ? { not: PostVisibility.PRIVATE } : PostVisibility.PUBLIC;
  }

  const where: Prisma.PostWhereInput = {
    authorId,
    deletedAt: null,
    ...(visibility ? { visibility } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.post.findMany({
      where,
      skip,
      take,
      orderBy: { publishedAt: "desc" },
      include: POST_INCLUDE,
    }),
    prisma.post.count({ where }),
  ]);

  const postIds = rows.map((row) => row.id);
  const likes =
    viewerId && postIds.length
      ? await prisma.like.findMany({
          where: { userId: viewerId, targetType: "POST", targetId: { in: postIds } },
          select: { targetId: true },
        })
      : [];
  const likedIds = new Set(likes.map((like) => like.targetId));

  const posts = rows.map((row) => mapPost(row, likedIds.has(row.id)));
  return paginatedResult(posts, total, page, pageSize);
}

export async function deletePost(
  postId: string,
  viewer: { userId: string; permissions: string[] },
): Promise<void> {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true, authorId: true },
  });
  if (!post) throw notFound("Post not found");

  if (post.authorId !== viewer.userId && !hasPermission(viewer.permissions, "admin:content")) {
    throw forbidden();
  }

  await prisma.post.update({ where: { id: postId }, data: { deletedAt: new Date() } });
  await prisma.feedItem.deleteMany({ where: { postId } });
}

function mapPost(
  row: {
    id: string;
    body: string;
    media: unknown;
    visibility: string;
    likeCount: number;
    commentCount: number;
    shareCount: number;
    publishedAt: Date;
    createdAt: Date;
    author: { id: string; username: string; name: string | null; avatarUrl: string | null };
    article?: { id: string; slug: string; title: string } | null;
    book?: { id: string; slug: string; title: string } | null;
  },
  viewerLiked: boolean,
): PostView {
  return {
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
    viewerLiked,
  };
}

/**
 * Single post with visibility enforcement. Hidden posts return NOT_FOUND rather
 * than FORBIDDEN so their existence is never leaked.
 */
export async function getPost(postId: string, viewerId: string | null): Promise<PostView> {
  const row = await prisma.post.findUnique({ where: { id: postId }, include: POST_INCLUDE });
  if (!row || row.deletedAt) throw notFound("Post not found");

  const isOwner = viewerId === row.authorId;
  if (!isOwner && row.visibility !== PostVisibility.PUBLIC) {
    if (row.visibility === PostVisibility.PRIVATE) throw notFound("Post not found");
    const follows = viewerId
      ? await prisma.follow.findUnique({
          where: { followerId_followingId: { followerId: viewerId, followingId: row.authorId } },
          select: { id: true },
        })
      : null;
    if (!follows) throw notFound("Post not found");
  }

  const liked = viewerId
    ? await prisma.like.findUnique({
        where: {
          userId_targetType_targetId: { userId: viewerId, targetType: "POST", targetId: postId },
        },
        select: { id: true },
      })
    : null;

  return mapPost(row, liked !== null);
}

/**
 * Increment the public share counter. Guests may share, but a private post can
 * only be shared by its author.
 */
export async function recordPostShare(
  postId: string,
  viewerId: string | null,
): Promise<{ shareCount: number }> {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true, authorId: true, visibility: true, deletedAt: true },
  });
  if (!post || post.deletedAt) throw notFound("Post not found");
  if (post.visibility === PostVisibility.PRIVATE && post.authorId !== viewerId) {
    throw notFound("Post not found");
  }

  const updated = await prisma.post.update({
    where: { id: postId },
    data: { shareCount: { increment: 1 } },
    select: { shareCount: true },
  });

  return { shareCount: updated.shareCount };
}

/**
 * CHANGE (social-home): public timeline used by the new /posts page.
 * Returns every PUBLIC, non-deleted post with pagination, optional text
 * search and sort, plus the viewer's like state. Guests are supported.
 */
export interface PublicPostsQuery extends PaginationQuery {
  sort?: "recent" | "popular";
  q?: string;
}

export async function listPublicPosts(
  viewerId: string | null,
  query: PublicPostsQuery,
): Promise<Paginated<PostView>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const q = query.q?.trim();

  const where: Prisma.PostWhereInput = {
    visibility: PostVisibility.PUBLIC,
    deletedAt: null,
    ...(q ? { body: { contains: q, mode: "insensitive" } } : {}),
  };

  const orderBy: Prisma.PostOrderByWithRelationInput[] =
    query.sort === "popular"
      ? [{ likeCount: "desc" }, { commentCount: "desc" }, { publishedAt: "desc" }]
      : [{ publishedAt: "desc" }];

  const [rows, total] = await Promise.all([
    prisma.post.findMany({ where, skip, take, orderBy, include: POST_INCLUDE }),
    prisma.post.count({ where }),
  ]);

  // Resolve viewer likes through the polymorphic Like table.
  const postIds = rows.map((row) => row.id);
  const likes =
    viewerId && postIds.length
      ? await prisma.like.findMany({
          where: { userId: viewerId, targetType: "POST", targetId: { in: postIds } },
          select: { targetId: true },
        })
      : [];
  const likedIds = new Set(likes.map((like) => like.targetId));

  return paginatedResult(
    rows.map((row) => mapPost(row, likedIds.has(row.id))),
    total,
    page,
    pageSize,
  );
}

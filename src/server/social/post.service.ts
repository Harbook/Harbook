import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { hasPermission } from "@/config/permissions";
import { PostVisibility } from "@prisma/client";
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
    include: {
      author: { select: { id: true, username: true, name: true, avatarUrl: true } },
      article: { select: { id: true, slug: true, title: true } },
      book: { select: { id: true, slug: true, title: true } },
    },
  });

  const followers = await prisma.follow.findMany({
    where: { followingId: authorId },
    select: { followerId: true },
  });
  if (followers.length > 0 && post.visibility !== PostVisibility.PRIVATE) {
    await prisma.feedItem.createMany({
      data: followers.map((f) => ({
        recipientId: f.followerId,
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

  const [rows, total] = await Promise.all([
    prisma.feedItem.findMany({
      where: { recipientId: userId },
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: {
        post: {
          include: {
            author: { select: { id: true, username: true, name: true, avatarUrl: true } },
            article: { select: { id: true, slug: true, title: true } },
            book: { select: { id: true, slug: true, title: true } },
          },
        },
      },
    }),
    prisma.feedItem.count({ where: { recipientId: userId } }),
  ]);

  // Resolve viewer likes separately (polymorphic Like table).
  const postIds = rows.map((r) => r.postId);
  const likes = postIds.length
    ? await prisma.like.findMany({
        where: { userId, targetType: "POST", targetId: { in: postIds } },
        select: { targetId: true },
      })
    : [];
  const likedIds = new Set(likes.map((l) => l.targetId));

  const posts = rows.map((r) => mapPost(r.post, likedIds.has(r.postId)));

  return paginatedResult(posts, total, page, pageSize);
}

export async function listPostsByAuthor(
  authorId: string,
  viewerId: string | null,
  query: ListPostsQuery,
): Promise<Paginated<PostView>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const isOwner = viewerId === authorId;
  const where = {
    authorId,
    ...(isOwner || query.includePrivate ? {} : { visibility: { not: PostVisibility.PRIVATE } }),
  };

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

  const postIds = rows.map((r) => r.id);
  const likes =
    viewerId && postIds.length
      ? await prisma.like.findMany({
          where: { userId: viewerId, targetType: "POST", targetId: { in: postIds } },
          select: { targetId: true },
        })
      : [];
  const likedIds = new Set(likes.map((l) => l.targetId));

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

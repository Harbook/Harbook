import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { hasPermission } from "@/config/permissions";
import { enqueueFanout } from "@/server/feed/fanout.service";
import { createLogger } from "@/server/core/logger";
import { PostVisibility } from "@prisma/client";
import type { Paginated, PaginationQuery } from "@/types/api.types";

const logger = createLogger("feed:posts");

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
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  article: { id: string; slug: string; title: string } | null;
  book: { id: string; slug: string; title: string } | null;
  viewerLiked: boolean;
}

export interface CreatePostInput {
  body: string;
  visibility?: PostVisibility;
  media?: unknown[];
  articleId?: string | null;
  bookId?: string | null;
}

async function assertContentOwnership(
  userId: string,
  permissions: string[],
  articleId?: string | null,
  bookId?: string | null,
): Promise<void> {
  if (articleId) {
    const article = await prisma.article.findUnique({
      where: { id: articleId },
      select: { authorId: true },
    });
    if (!article) throw notFound("Article not found");
    if (article.authorId !== userId && !hasPermission(permissions, "admin:content"))
      throw forbidden();
  }
  if (bookId) {
    const book = await prisma.book.findUnique({
      where: { id: bookId },
      select: { authorId: true },
    });
    if (!book) throw notFound("Book not found");
    if (book.authorId !== userId && !hasPermission(permissions, "admin:content")) throw forbidden();
  }
}

export async function createPost(
  authorId: string,
  permissions: string[],
  input: CreatePostInput,
): Promise<PostView> {
  const body = input.body.trim();
  if (!body && (!input.media || input.media.length === 0)) {
    throw badRequest("Post cannot be empty", { field: "body" });
  }
  if (body.length > 2000)
    throw badRequest("Post is too long (max 2000 characters)", { field: "body" });

  await assertContentOwnership(authorId, permissions, input.articleId, input.bookId);

  const post = await prisma.post.create({
    data: {
      authorId,
      body,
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

  await enqueueFanout(post.id).catch((error) =>
    logger.warn({ err: error, postId: post.id }, "Failed to enqueue fanout"),
  );

  logger.info({ postId: post.id, authorId, visibility: post.visibility }, "Post created");
  return mapPost(post, false);
}

export async function deletePost(
  postId: string,
  viewer: { userId: string; permissions: string[] },
): Promise<void> {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true, authorId: true, deletedAt: true },
  });
  if (!post || post.deletedAt) throw notFound("Post not found");
  if (post.authorId !== viewer.userId && !hasPermission(viewer.permissions, "admin:content")) {
    throw forbidden();
  }

  await prisma.post.update({ where: { id: postId }, data: { deletedAt: new Date() } });
  await prisma.feedItem.deleteMany({ where: { postId } });
  logger.info({ postId, actor: viewer.userId }, "Post deleted");
}

export async function listPostsByAuthor(
  authorId: string,
  viewerId: string | null,
  query: PaginationQuery,
): Promise<Paginated<PostView>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const where = {
    authorId,
    deletedAt: null,
    ...(viewerId === authorId ? {} : { visibility: { not: PostVisibility.PRIVATE } }),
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
        // Conditional spread: only add `likes` when a viewer exists.
        // `likes` must exist as a relation on Post in your Prisma schema.
        ...(viewerId ? { likes: { where: { userId: viewerId }, select: { id: true } } } : {}),
      },
    }),
    prisma.post.count({ where }),
  ]);

  const items = rows.map((row) => {
    const likes = (row as { likes?: { id: string }[] }).likes ?? [];
    return mapPost(row, viewerId ? likes.length > 0 : false);
  });
  return paginatedResult(items, total, page, pageSize);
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

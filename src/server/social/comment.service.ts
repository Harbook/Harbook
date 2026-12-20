import type { CommentStatus, Prisma, TargetType } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { hasPermission } from "@/config/permissions";
import { createLogger } from "@/server/core/logger";
import { createNotification } from "@/server/notifications/notification.service";
import type { Paginated, PaginationQuery } from "@/types/api.types";
import { isPrivateCommentTarget } from "@/config/collaboration";

const logger = createLogger("social:comments");

export interface CommentView {
  id: string;
  body: string;
  status: CommentStatus;
  likeCount: number;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  replyCount: number;
  viewerLiked: boolean;
}

const commentSelect = {
  id: true,
  body: true,
  status: true,
  likeCount: true,
  parentId: true,
  createdAt: true,
  updatedAt: true,
  author: { select: { id: true, username: true, name: true, avatarUrl: true } },
  _count: { select: { replies: { where: { status: "VISIBLE" } } } },
} satisfies Prisma.CommentSelect;

type CommentRow = Prisma.CommentGetPayload<{ select: typeof commentSelect }>;

function map(row: CommentRow, viewerLiked: boolean): CommentView {
  return {
    id: row.id,
    body: row.body,
    status: row.status,
    likeCount: row.likeCount,
    parentId: row.parentId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    author: row.author,
    replyCount: row._count.replies,
    viewerLiked,
  };
}

async function likedIds(userId: string | null, ids: string[]): Promise<Set<string>> {
  if (!userId || ids.length === 0) return new Set();
  const rows = await prisma.like.findMany({
    where: { userId, targetType: "COMMENT", targetId: { in: ids } },
    select: { targetId: true },
  });
  return new Set(rows.map((row) => row.targetId));
}

async function resolveTarget(targetType: TargetType, targetId: string) {
  if (targetType === "ARTICLE") {
    return prisma.article.findUnique({
      where: { id: targetId },
      select: { id: true, authorId: true, slug: true, title: true, status: true },
    });
  }
  if (targetType === "BOOK") {
    return prisma.book.findUnique({
      where: { id: targetId },
      select: { id: true, authorId: true, slug: true, title: true, status: true },
    });
  }
  if (targetType === "CHAPTER") {
    const chapter = await prisma.chapter.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        status: true,
        book: { select: { authorId: true, slug: true, title: true } },
      },
    });
    return chapter
      ? {
          id: chapter.id,
          authorId: chapter.book.authorId,
          slug: chapter.book.slug,
          title: chapter.book.title,
          status: chapter.status,
        }
      : null;
  }
  if (targetType === "POST") {
    const post = await prisma.post.findUnique({
      where: { id: targetId },
      select: { id: true, authorId: true, deletedAt: true },
    });
    return post && !post.deletedAt
      ? { id: post.id, authorId: post.authorId, slug: null, title: null, status: "PUBLISHED" }
      : null;
  }
  throw badRequest("Comments are not supported on this target.", { field: "targetType" });
}

export async function listComments(
  query: PaginationQuery & { targetType: TargetType; targetId: string; parentId?: string | null },
  viewerId: string | null,
): Promise<Paginated<CommentView>> {
  const { page, pageSize, skip, take } = getPagination(query);

  const where: Prisma.CommentWhereInput = {
    targetType: query.targetType,
    targetId: query.targetId,
    status: "VISIBLE",
    parentId: query.parentId ?? null,
  };

  const [rows, total] = await Promise.all([
    prisma.comment.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "asc" },
      select: commentSelect,
    }),
    prisma.comment.count({ where }),
  ]);

  const liked = await likedIds(
    viewerId,
    rows.map((row) => row.id),
  );
  return paginatedResult(
    rows.map((row) => map(row, liked.has(row.id))),
    total,
    page,
    pageSize,
  );
}

export async function createComment(
  authorId: string,
  input: { targetType: TargetType; targetId: string; body: string; parentId?: string | null },
): Promise<CommentView> {
  const body = input.body.trim();
  if (!body) throw badRequest("Write something first.", { field: "body" });
  if (body.length > 2000)
    throw badRequest("Comments are limited to 2000 characters.", { field: "body" });

  const target = await resolveTarget(input.targetType, input.targetId);
  if (!target) throw notFound("Target not found");

  let parentAuthorId: string | null = null;
  if (input.parentId) {
    const parent = await prisma.comment.findUnique({
      where: { id: input.parentId },
      select: {
        id: true,
        authorId: true,
        targetType: true,
        targetId: true,
        status: true,
        parentId: true,
      },
    });
    if (!parent || parent.status !== "VISIBLE")
      throw notFound("The comment you replied to is gone.");
    if (parent.targetId !== input.targetId || parent.targetType !== input.targetType) {
      throw badRequest("Reply does not belong to this thread.", { field: "parentId" });
    }
    // Keep threads two levels deep so the UI stays readable.
    if (parent.parentId)
      throw badRequest("Replies can only be one level deep.", { field: "parentId" });
    parentAuthorId = parent.authorId;
  }

  const comment = await prisma.comment.create({
    data: {
      authorId,
      targetType: input.targetType,
      targetId: input.targetId,
      parentId: input.parentId ?? null,
      body,
    },
    select: commentSelect,
  });

  if (input.targetType === "ARTICLE") {
    await prisma.article.update({
      where: { id: input.targetId },
      data: { commentCount: { increment: 1 } },
    });
  } else if (input.targetType === "BOOK") {
    await prisma.book.update({
      where: { id: input.targetId },
      data: { commentCount: { increment: 1 } },
    });
  } else if (input.targetType === "POST") {
    await prisma.post.update({
      where: { id: input.targetId },
      data: { commentCount: { increment: 1 } },
    });
  }

  const recipientId = parentAuthorId ?? target.authorId;
  if (recipientId && recipientId !== authorId) {
    const actor = await prisma.user.findUnique({
      where: { id: authorId },
      select: { username: true, name: true },
    });
    if (actor) {
      await createNotification({
        userId: recipientId,
        type: "comment",
        title: parentAuthorId
          ? `${actor.name ?? actor.username} replied to your comment`
          : `${actor.name ?? actor.username} commented on your work`,
        body: body.slice(0, 140),
        data: {
          contentType:
            input.targetType === "BOOK" || input.targetType === "CHAPTER"
              ? "BOOK"
              : input.targetType,
          contentSlug: target.slug,
          commentId: comment.id,
          targetId: input.targetId,
          targetType: input.targetType,
          actorUsername: actor.username,
        },
      }).catch((error) => logger.warn({ err: error }, "Comment notification failed"));
    }
  }

  return map(comment, false);
}

export async function updateComment(
  commentId: string,
  viewer: { userId: string; permissions: string[] },
  body: string,
): Promise<CommentView> {
  const trimmed = body.trim();
  if (!trimmed) throw badRequest("Write something first.", { field: "body" });

  const existing = await prisma.comment.findUnique({
    where: { id: commentId },
    select: {
      id: true,
      authorId: true,
      status: true,
      targetType: true,
    },
  });
  // Workspace discussions are only reachable through the collaboration API.
  if (existing && isPrivateCommentTarget(String(existing.targetType)))
    throw notFound("Comment not found");
  if (!existing || existing.status === "DELETED") throw notFound("Comment not found");
  if (existing.authorId !== viewer.userId && !hasPermission(viewer.permissions, "admin:content"))
    throw forbidden();

  const updated = await prisma.comment.update({
    where: { id: commentId },
    data: { body: trimmed, updatedAt: new Date() },
    select: commentSelect,
  });
  return map(updated, false);
}

export async function deleteComment(
  commentId: string,
  viewer: { userId: string; permissions: string[] },
): Promise<void> {
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    select: {
      id: true,
      authorId: true,
      targetType: true,
      targetId: true,
      status: true,
      parentId: true,
    },
  });
  // Workspace discussions are only reachable through the collaboration API.
  if (comment && isPrivateCommentTarget(String(comment.targetType)))
    throw notFound("Comment not found");
  if (!comment) throw notFound("Comment not found");
  if (comment.authorId !== viewer.userId && !hasPermission(viewer.permissions, "admin:content"))
    throw forbidden();
  if (comment.status === "DELETED") return;

  const replies = await prisma.comment.count({ where: { parentId: commentId, status: "VISIBLE" } });

  await prisma.comment.update({
    where: { id: commentId },
    data: { status: "DELETED", deletedAt: new Date() },
  });

  // A removed parent takes its replies with it, and counters stay accurate.
  let removed = 1;
  if (replies > 0) {
    const cascade = await prisma.comment.updateMany({
      where: { parentId: commentId, status: "VISIBLE" },
      data: { status: "DELETED", deletedAt: new Date() },
    });
    removed += cascade.count;
  }

  const decrement = { commentCount: { decrement: removed } };
  if (comment.targetType === "ARTICLE") {
    await prisma.article.update({ where: { id: comment.targetId }, data: decrement });
  } else if (comment.targetType === "BOOK") {
    await prisma.book.update({ where: { id: comment.targetId }, data: decrement });
  } else if (comment.targetType === "POST") {
    await prisma.post.update({ where: { id: comment.targetId }, data: decrement });
  }

  logger.info({ commentId, removed, actor: viewer.userId }, "Comment deleted");
}

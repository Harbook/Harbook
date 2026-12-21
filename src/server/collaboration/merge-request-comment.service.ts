import type { Prisma } from "@prisma/client";
import type { z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { PaginationQuery } from "@/types/api.types";
import {
  getWorkspaceContext,
  MEMBER_USER_SELECT,
  recordActivity,
  requireCapability,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import { recordMentions } from "./mention.service";
import { diffDocuments } from "./merge-diff";
import { loadBranchTarget } from "./merge-engine.service";
import type { createMrCommentSchema } from "./collaboration-merge-comment.schemas";

const COMMENT_SELECT = {
  id: true,
  body: true,
  status: true,
  likeCount: true,
  parentId: true,
  targetType: true,
  targetId: true,
  createdAt: true,
  updatedAt: true,
  author: { select: MEMBER_USER_SELECT },
  anchor: { select: { id: true, blockKey: true, blockText: true, resolvedAt: true } },
} satisfies Prisma.CommentSelect;

type CommentRow = Prisma.CommentGetPayload<{ select: typeof COMMENT_SELECT }>;

function mapComment(row: CommentRow, liked: boolean, replyCount = 0) {
  return {
    id: row.id,
    body: row.status === "DELETED" ? "" : row.body,
    deleted: row.status === "DELETED",
    likeCount: row.likeCount,
    parentId: row.parentId,
    viewerLiked: liked,
    replyCount,
    blockKey: row.anchor?.blockKey ?? null,
    blockText: row.anchor?.blockText ?? null,
    resolvedAt: row.anchor?.resolvedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    author: row.author,
  };
}

async function likedSet(userId: string, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await prisma.like.findMany({
    where: { userId, targetType: "COMMENT", targetId: { in: ids } },
    select: { targetId: true },
  });
  return new Set(rows.map((row) => row.targetId));
}

async function requireMergeRequest(workspaceId: string, mrId: string) {
  const row = await prisma.mergeRequest.findFirst({
    where: { id: mrId, workspaceId },
    select: {
      id: true,
      number: true,
      authorId: true,
      branchId: true,
      status: true,
      reviewers: { select: { userId: true } },
    },
  });
  if (!row) throw notFound("Merge Request not found");
  return row;
}

async function requireMrComment(workspaceId: string, mrId: string, commentId: string) {
  await requireMergeRequest(workspaceId, mrId);
  const comment = await prisma.comment.findFirst({
    where: {
      id: commentId,
      targetType: "MERGE_REQUEST",
      targetId: mrId,
      status: { not: "DELETED" },
    },
    select: {
      id: true,
      authorId: true,
      parentId: true,
      anchor: { select: { id: true, blockKey: true, resolvedAt: true } },
    },
  });
  if (!comment) throw notFound("Comment not found");
  return comment;
}

/** Threads (root + replies) for one Merge Request, optionally per block. */
export async function listMergeRequestComments(
  workspaceId: string,
  userId: string,
  mrId: string,
  query: PaginationQuery & { blockKey?: string; state?: "open" | "resolved" | "all" },
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  await requireMergeRequest(workspaceId, mrId);
  const { page, pageSize, skip, take } = getPagination(query);

  // One anchor filter object — spreading `anchor` repeatedly would silently
  // overwrite the blockKey condition with the state condition.
  const anchorFilter: Prisma.CommentAnchorWhereInput = {
    ...(query.blockKey ? { blockKey: query.blockKey } : {}),
    ...(query.state === "open" ? { resolvedAt: null } : {}),
    ...(query.state === "resolved" ? { resolvedAt: { not: null } } : {}),
  };

  const where: Prisma.CommentWhereInput = {
    targetType: "MERGE_REQUEST",
    targetId: mrId,
    parentId: null,
    status: { not: "DELETED" },
    ...(Object.keys(anchorFilter).length > 0 ? { anchor: { is: anchorFilter } } : {}),
  };

  const [roots, total] = await Promise.all([
    prisma.comment.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "asc" },
      select: COMMENT_SELECT,
    }),
    prisma.comment.count({ where }),
  ]);

  const rootIds = roots.map((root) => root.id);
  const replies = rootIds.length
    ? await prisma.comment.findMany({
        where: { parentId: { in: rootIds }, status: { not: "DELETED" } },
        orderBy: { createdAt: "asc" },
        select: COMMENT_SELECT,
        take: 500,
      })
    : [];

  const liked = await likedSet(userId, [...rootIds, ...replies.map((reply) => reply.id)]);
  const byParent = new Map<string, CommentRow[]>();
  for (const reply of replies) {
    const list = byParent.get(reply.parentId ?? "") ?? [];
    list.push(reply);
    byParent.set(reply.parentId ?? "", list);
  }

  return paginatedResult(
    roots.map((root) => {
      const children = byParent.get(root.id) ?? [];
      return {
        ...mapComment(root, liked.has(root.id), children.length),
        replies: children.map((child) => mapComment(child, liked.has(child.id))),
      };
    }),
    total,
    page,
    pageSize,
  );
}

/** Everyone who already took part in this request's discussion. */
async function participants(
  mrId: string,
  excludeUserId: string,
  extra: string[],
): Promise<string[]> {
  const rows = await prisma.comment.findMany({
    where: { targetType: "MERGE_REQUEST", targetId: mrId, status: { not: "DELETED" } },
    select: { authorId: true },
  });
  return [...new Set([...rows.map((row) => row.authorId), ...extra])].filter(
    (id) => id !== excludeUserId,
  );
}

export async function createMergeRequestComment(
  workspaceId: string,
  userId: string,
  mrId: string,
  input: z.infer<typeof createMrCommentSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "discussion.participate");
  const request = await requireMergeRequest(workspaceId, mrId);

  let blockText: string | null = null;
  if (input.blockKey) {
    const branch = await prisma.documentBranch.findUnique({
      where: { id: request.branchId },
      select: { content: true, chapterId: true, articleId: true },
    });
    if (!branch) throw notFound("Branch not found");
    const target = await loadBranchTarget(branch);
    const diff = diffDocuments(target.content, branch.content);
    const change = diff.changes.find((item) => item.blockKey === input.blockKey);
    if (!change) throw badRequest("This block is no longer part of the comparison");
    blockText = (change.after ?? change.before)?.text ?? null;
  }

  if (input.parentId) {
    const parent = await prisma.comment.findFirst({
      where: { id: input.parentId, targetType: "MERGE_REQUEST", targetId: mrId, status: "VISIBLE" },
      select: { id: true, parentId: true },
    });
    if (!parent) throw notFound("The comment you replied to is gone");
    if (parent.parentId)
      throw badRequest("Replies can only be one level deep", { field: "parentId" });
  }

  const targets = await participants(mrId, userId, [
    request.authorId,
    ...request.reviewers.map((reviewer) => reviewer.userId),
  ]);

  return prisma.$transaction(async (tx) => {
    const comment = await tx.comment.create({
      data: {
        authorId: userId,
        targetType: "MERGE_REQUEST",
        targetId: mrId,
        parentId: input.parentId ?? null,
        body: input.body.trim(),
      },
      select: COMMENT_SELECT,
    });

    // Anchor lives on the thread root; replies inherit it through parentId.
    if (!input.parentId) {
      await tx.commentAnchor.create({
        data: {
          commentId: comment.id,
          mergeRequestId: mrId,
          blockKey: input.blockKey ?? null,
          blockText,
        },
      });
    }

    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "mr.comment_added",
      entityType: "merge_request",
      entityId: mrId,
      payload: { number: request.number, commentId: comment.id, blockKey: input.blockKey ?? null },
    });
    const data = {
      mrId,
      number: request.number,
      commentId: comment.id,
      blockKey: input.blockKey ?? null,
    };

    await queueCollaborationEvent(tx, activity.id, {
      event: "mr.comment_added",
      workspaceId,
      actorId: userId,
      targets,
      data,
    });

    const mentions = await recordMentions(tx, {
      workspaceId,
      commentId: comment.id,
      actorId: userId,
      body: input.body,
      allowEveryone: ctx.settings.discussions.allowEveryoneMention,
      canUseEveryone: ctx.capabilities.has("discussion.moderate"),
    });
    const extra = mentions.newTargets.filter((id) => !targets.includes(id));
    if (extra.length > 0) {
      await queueCollaborationEvent(
        tx,
        activity.id,
        {
          event: "mention.created",
          workspaceId,
          actorId: userId,
          targets: extra,
          data,
        },
        { idempotencyKey: `collab:mention:${comment.id}` },
      );
    }

    const fresh = await tx.comment.findUnique({
      where: { id: comment.id },
      select: COMMENT_SELECT,
    });
    return mapComment(fresh ?? comment, false);
  });
}

export async function editMergeRequestComment(
  workspaceId: string,
  userId: string,
  mrId: string,
  commentId: string,
  body: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "discussion.participate");
  const request = await requireMergeRequest(workspaceId, mrId);
  const existing = await requireMrComment(workspaceId, mrId, commentId);
  if (existing.authorId !== userId) throw forbidden("You can only edit your own comments");

  return prisma.$transaction(async (tx) => {
    await tx.comment.update({
      where: { id: commentId },
      data: { body: body.trim(), updatedAt: new Date() },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "mr.comment_edited",
      entityType: "merge_request",
      entityId: mrId,
      payload: { commentId },
    });
    const mentions = await recordMentions(tx, {
      workspaceId,
      commentId,
      actorId: userId,
      body,
      allowEveryone: ctx.settings.discussions.allowEveryoneMention,
      canUseEveryone: ctx.capabilities.has("discussion.moderate"),
    });
    if (mentions.newTargets.length > 0) {
      await queueCollaborationEvent(
        tx,
        activity.id,
        {
          event: "mention.created",
          workspaceId,
          actorId: userId,
          targets: mentions.newTargets,
          data: { mrId, number: request.number, commentId },
        },
        { idempotencyKey: `collab:mention:${commentId}:${activity.id}` },
      );
    }
    const fresh = await tx.comment.findUnique({ where: { id: commentId }, select: COMMENT_SELECT });
    if (!fresh) throw notFound("Comment not found");
    return mapComment(fresh, false);
  });
}

export async function deleteMergeRequestComment(
  workspaceId: string,
  userId: string,
  mrId: string,
  commentId: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "discussion.participate");
  await requireMergeRequest(workspaceId, mrId);
  const existing = await requireMrComment(workspaceId, mrId, commentId);
  if (existing.authorId !== userId && !ctx.capabilities.has("discussion.moderate")) {
    throw forbidden("You cannot delete this comment");
  }

  await prisma.$transaction(async (tx) => {
    await tx.comment.update({
      where: { id: commentId },
      data: { status: "DELETED", deletedAt: new Date() },
    });
    if (!existing.parentId) {
      await tx.comment.updateMany({
        where: { parentId: commentId, status: "VISIBLE" },
        data: { status: "DELETED", deletedAt: new Date() },
      });
    }
    await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "mr.comment_deleted",
      entityType: "merge_request",
      entityId: mrId,
      payload: { commentId },
    });
  });
  return { id: commentId, deleted: true as const };
}

/** Resolve/reopen a review thread. Reviewers, the MR author and the thread author may act. */
export async function resolveMergeRequestThread(
  workspaceId: string,
  userId: string,
  mrId: string,
  commentId: string,
  resolved: boolean,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "discussion.participate");
  const request = await requireMergeRequest(workspaceId, mrId);
  const comment = await requireMrComment(workspaceId, mrId, commentId);
  if (!comment.anchor) throw badRequest("Only a thread root can be resolved");

  const allowed =
    comment.authorId === userId ||
    request.authorId === userId ||
    ctx.capabilities.has("mr.review") ||
    ctx.capabilities.has("mr.merge") ||
    ctx.capabilities.has("discussion.moderate");
  if (!allowed) throw forbidden("You cannot resolve this thread");

  await prisma.$transaction(async (tx) => {
    await tx.commentAnchor.update({
      where: { id: comment.anchor!.id },
      data: { resolvedAt: resolved ? new Date() : null, resolvedById: resolved ? userId : null },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: resolved ? "mr.comment_resolved" : "mr.comment_reopened",
      entityType: "merge_request",
      entityId: mrId,
      payload: { commentId, blockKey: comment.anchor!.blockKey },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: resolved ? "mr.comment_resolved" : "mr.comment_reopened",
      workspaceId,
      actorId: userId,
      targets: [comment.authorId],
      data: { mrId, number: request.number, commentId },
    });
  });
  return { id: commentId, resolved };
}

/** Reactions reuse the Like table, guarded by workspace membership. */
export async function toggleMergeRequestCommentReaction(
  workspaceId: string,
  userId: string,
  mrId: string,
  commentId: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "discussion.participate");
  await requireMrComment(workspaceId, mrId, commentId);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.like.findUnique({
      where: { userId_targetType_targetId: { userId, targetType: "COMMENT", targetId: commentId } },
      select: { id: true },
    });
    if (existing) {
      await tx.like.delete({ where: { id: existing.id } });
      const row = await tx.comment.update({
        where: { id: commentId },
        data: { likeCount: { decrement: 1 } },
        select: { likeCount: true },
      });
      return { liked: false, likeCount: Math.max(0, row.likeCount) };
    }
    await tx.like.create({ data: { userId, targetType: "COMMENT", targetId: commentId } });
    const row = await tx.comment.update({
      where: { id: commentId },
      data: { likeCount: { increment: 1 } },
      select: { likeCount: true },
    });
    return { liked: true, likeCount: row.likeCount };
  });
}

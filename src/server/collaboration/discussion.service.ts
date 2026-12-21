import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { DEFAULT_DISCUSSION_CHANNELS, isCapability, type Capability } from "@/config/collaboration";
import type { PaginationQuery } from "@/types/api.types";
import {
  getWorkspaceContext,
  MEMBER_USER_SELECT,
  recordActivity,
  requireCapability,
  requireWorkspaceChapter,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import { recordMentions } from "./mention.service";
import type { WorkspaceContext } from "./collaboration.core";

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
} satisfies Prisma.CommentSelect;

type CommentRow = Prisma.CommentGetPayload<{ select: typeof COMMENT_SELECT }>;

function mapComment(row: CommentRow, liked: boolean, replyCount = 0) {
  return {
    id: row.id,
    body: row.status === "DELETED" ? "" : row.body,
    deleted: row.status === "DELETED",
    likeCount: row.likeCount,
    parentId: row.parentId,
    replyCount,
    viewerLiked: liked,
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
  return new Set(rows.map((r) => r.targetId));
}

function assertParticipant(ctx: WorkspaceContext) {
  requireCapability(ctx, "discussion.participate");
}

/** Idempotent channel seeding — works for workspaces created before M2b. */
export async function listChannels(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");

  await prisma.discussionChannel.createMany({
    data: DEFAULT_DISCUSSION_CHANNELS.map((channel) => ({
      workspaceId,
      key: channel.key,
      name: channel.name,
      postCapability: channel.postCapability,
      sortOrder: channel.sortOrder,
    })),
    skipDuplicates: true,
  });

  const channels = await prisma.discussionChannel.findMany({
    where: { workspaceId, isArchived: false },
    orderBy: { sortOrder: "asc" },
    select: { id: true, key: true, name: true, description: true, postCapability: true },
  });

  const counts = await prisma.comment.groupBy({
    by: ["targetId"],
    where: {
      targetType: "WORKSPACE",
      targetId: { in: channels.map((c) => c.id) },
      parentId: null,
      status: { not: "DELETED" },
    },
    _count: { _all: true },
  });
  const countMap = new Map(counts.map((row) => [row.targetId, row._count._all]));

  return {
    channels: channels.map((channel) => ({
      ...channel,
      threadCount: countMap.get(channel.id) ?? 0,
      canPost:
        !channel.postCapability ||
        (isCapability(channel.postCapability) &&
          ctx.capabilities.has(channel.postCapability as Capability)),
    })),
    allowEveryoneMention:
      ctx.settings.discussions.allowEveryoneMention && ctx.capabilities.has("discussion.moderate"),
  };
}

async function requireChannel(workspaceId: string, channelId: string) {
  const channel = await prisma.discussionChannel.findFirst({
    where: { id: channelId, workspaceId, isArchived: false },
  });
  if (!channel) throw notFound("Channel not found");
  return channel;
}

async function requireThread(workspaceId: string, threadId: string) {
  const thread = await prisma.discussionThread.findFirst({
    where: { id: threadId, workspaceId },
    include: { rootComment: { select: COMMENT_SELECT } },
  });
  if (!thread || thread.rootComment.status === "DELETED") throw notFound("Discussion not found");
  return thread;
}

export async function listThreads(
  workspaceId: string,
  userId: string,
  query: PaginationQuery & {
    channelId?: string;
    chapterId?: string;
    state?: "open" | "resolved" | "all";
  },
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const { page, pageSize, skip, take } = getPagination(query);

  if (!query.channelId && !query.chapterId) throw badRequest("Provide channelId or chapterId");
  if (query.chapterId) await requireWorkspaceChapter(workspaceId, query.chapterId);
  if (query.channelId) await requireChannel(workspaceId, query.channelId);

  const where: Prisma.DiscussionThreadWhereInput = {
    workspaceId,
    ...(query.chapterId ? { chapterId: query.chapterId } : {}),
    ...(query.state === "resolved" ? { resolvedAt: { not: null } } : {}),
    ...(query.state !== "all" && query.state !== "resolved" ? { resolvedAt: null } : {}),
    rootComment: {
      status: { not: "DELETED" },
      ...(query.channelId ? { targetType: "WORKSPACE" as const, targetId: query.channelId } : {}),
    },
  };

  const [rows, total] = await Promise.all([
    prisma.discussionThread.findMany({
      where,
      skip,
      take,
      orderBy: { updatedAt: "desc" },
      include: {
        rootComment: { select: COMMENT_SELECT },
        resolvedBy: { select: MEMBER_USER_SELECT },
        chapter: { select: { id: true, title: true, updatedAt: true } },
      },
    }),
    prisma.discussionThread.count({ where }),
  ]);

  const rootIds = rows.map((row) => row.rootCommentId);
  const [replyCounts, liked] = await Promise.all([
    rootIds.length
      ? prisma.comment.groupBy({
          by: ["parentId"],
          where: { parentId: { in: rootIds }, status: "VISIBLE" },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    likedSet(userId, rootIds),
  ]);
  const replyMap = new Map(replyCounts.map((row) => [row.parentId ?? "", row._count._all]));

  return paginatedResult(
    rows.map((row) => ({
      id: row.id,
      channelId: query.channelId ?? null,
      chapterId: row.chapterId,
      chapterTitle: row.chapter?.title ?? null,
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
      resolvedBy: row.resolvedBy,
      // PRD §9.2: flag threads whose referenced content changed afterwards.
      outdated: Boolean(
        row.chapter &&
        row.contextUpdatedAt &&
        row.chapter.updatedAt.getTime() > row.contextUpdatedAt.getTime(),
      ),
      updatedAt: row.updatedAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      comment: mapComment(
        row.rootComment,
        liked.has(row.rootCommentId),
        replyMap.get(row.rootCommentId) ?? 0,
      ),
    })),
    total,
    page,
    pageSize,
  );
}

export async function getThread(workspaceId: string, userId: string, threadId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const thread = await requireThread(workspaceId, threadId);

  const replies = await prisma.comment.findMany({
    where: { parentId: thread.rootCommentId, status: { not: "DELETED" } },
    orderBy: { createdAt: "asc" },
    select: COMMENT_SELECT,
    take: 200,
  });
  const liked = await likedSet(userId, [thread.rootCommentId, ...replies.map((r) => r.id)]);
  const chapter = thread.chapterId
    ? await prisma.chapter.findUnique({
        where: { id: thread.chapterId },
        select: { id: true, title: true, updatedAt: true },
      })
    : null;

  return {
    thread: {
      id: thread.id,
      chapterId: thread.chapterId,
      chapterTitle: chapter?.title ?? null,
      resolvedAt: thread.resolvedAt?.toISOString() ?? null,
      outdated: Boolean(
        chapter &&
        thread.contextUpdatedAt &&
        chapter.updatedAt.getTime() > thread.contextUpdatedAt.getTime(),
      ),
      canResolve:
        ctx.capabilities.has("discussion.moderate") || thread.rootComment.author.id === userId,
      canModerate: ctx.capabilities.has("discussion.moderate"),
      comment: mapComment(thread.rootComment, liked.has(thread.rootCommentId), replies.length),
      replies: replies.map((row) => mapComment(row, liked.has(row.id))),
    },
  };
}

export async function createThread(
  workspaceId: string,
  userId: string,
  input: { channelId?: string; chapterId?: string; body: string },
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  assertParticipant(ctx);

  let targetType: "WORKSPACE" | "WORKSPACE_CHAPTER";
  let targetId: string;
  let contextUpdatedAt: Date | null = null;

  if (input.channelId) {
    const channel = await requireChannel(workspaceId, input.channelId);
    if (channel.postCapability) {
      if (!isCapability(channel.postCapability) || !ctx.capabilities.has(channel.postCapability)) {
        throw forbidden("You cannot post in this channel");
      }
    }
    targetType = "WORKSPACE";
    targetId = channel.id;
  } else {
    const chapter = await requireWorkspaceChapter(workspaceId, input.chapterId!);
    targetType = "WORKSPACE_CHAPTER";
    targetId = chapter.id;
    contextUpdatedAt = chapter.updatedAt;
  }

  return prisma.$transaction(async (tx) => {
    const comment = await tx.comment.create({
      data: { authorId: userId, targetType, targetId, body: input.body.trim() },
      select: COMMENT_SELECT,
    });
    const thread = await tx.discussionThread.create({
      data: {
        workspaceId,
        rootCommentId: comment.id,
        chapterId: input.chapterId ?? null,
        contextUpdatedAt,
      },
      select: { id: true },
    });

    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "discussion.created",
      entityType: "discussion",
      entityId: thread.id,
      payload: { chapterId: input.chapterId ?? null, channelId: input.channelId ?? null },
    });

    const mentions = await recordMentions(tx, {
      workspaceId,
      commentId: comment.id,
      actorId: userId,
      body: input.body,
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
          data: { threadId: thread.id, commentId: comment.id, chapterId: input.chapterId ?? null },
        },
        { idempotencyKey: `collab:mention:${comment.id}` },
      );
    }

    return { threadId: thread.id, comment: mapComment(comment, false) };
  });
}

export async function replyToThread(
  workspaceId: string,
  userId: string,
  threadId: string,
  body: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  assertParticipant(ctx);
  const thread = await requireThread(workspaceId, threadId);

  // Participants = everyone who already wrote in this thread (minus the actor).
  const previous = await prisma.comment.findMany({
    where: {
      OR: [{ id: thread.rootCommentId }, { parentId: thread.rootCommentId }],
      status: { not: "DELETED" },
    },
    select: { authorId: true },
  });
  const participants = [...new Set(previous.map((row) => row.authorId))].filter(
    (id) => id !== userId,
  );

  return prisma.$transaction(async (tx) => {
    const comment = await tx.comment.create({
      data: {
        authorId: userId,
        targetType: thread.rootComment.targetType,
        targetId: thread.rootComment.targetId,
        parentId: thread.rootCommentId,
        body: body.trim(),
      },
      select: COMMENT_SELECT,
    });
    await tx.discussionThread.update({ where: { id: threadId }, data: { updatedAt: new Date() } });

    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "discussion.replied",
      entityType: "discussion",
      entityId: threadId,
      payload: { commentId: comment.id },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "discussion.reply",
      workspaceId,
      actorId: userId,
      targets: participants,
      data: { threadId, commentId: comment.id, chapterId: thread.chapterId },
    });

    const mentions = await recordMentions(tx, {
      workspaceId,
      commentId: comment.id,
      actorId: userId,
      body,
      allowEveryone: ctx.settings.discussions.allowEveryoneMention,
      canUseEveryone: ctx.capabilities.has("discussion.moderate"),
    });
    const extra = mentions.newTargets.filter((id) => !participants.includes(id));
    if (extra.length > 0) {
      await queueCollaborationEvent(
        tx,
        activity.id,
        {
          event: "mention.created",
          workspaceId,
          actorId: userId,
          targets: extra,
          data: { threadId, commentId: comment.id, chapterId: thread.chapterId },
        },
        { idempotencyKey: `collab:mention:${comment.id}` },
      );
    }

    return mapComment(comment, false);
  });
}

export async function resolveThread(
  workspaceId: string,
  userId: string,
  threadId: string,
  resolved: boolean,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  assertParticipant(ctx);
  const thread = await requireThread(workspaceId, threadId);

  if (!ctx.capabilities.has("discussion.moderate") && thread.rootComment.author.id !== userId) {
    throw forbidden("Only the thread author or a moderator can resolve this discussion");
  }

  await prisma.$transaction(async (tx) => {
    await tx.discussionThread.update({
      where: { id: threadId },
      data: { resolvedAt: resolved ? new Date() : null, resolvedById: resolved ? userId : null },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: resolved ? "discussion.resolved" : "discussion.reopened",
      entityType: "discussion",
      entityId: threadId,
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: resolved ? "discussion.resolved" : "discussion.reopened",
      workspaceId,
      actorId: userId,
      targets: [thread.rootComment.author.id],
      data: { threadId, chapterId: thread.chapterId },
    });
  });
  return { id: threadId, resolved };
}

/** Workspace-scoped comment guard: never reachable without membership. */
async function requireWorkspaceComment(workspaceId: string, commentId: string) {
  const comment = await prisma.comment.findFirst({
    where: {
      id: commentId,
      targetType: { in: ["WORKSPACE", "WORKSPACE_CHAPTER"] },
      OR: [
        { discussionThread: { workspaceId } },
        { parent: { discussionThread: { workspaceId } } },
      ],
    },
    select: { id: true, authorId: true, status: true, parentId: true, body: true },
  });
  if (!comment || comment.status === "DELETED") throw notFound("Comment not found");
  return comment;
}

export async function editDiscussionComment(
  workspaceId: string,
  userId: string,
  commentId: string,
  body: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  assertParticipant(ctx);
  const existing = await requireWorkspaceComment(workspaceId, commentId);
  if (existing.authorId !== userId) throw forbidden("You can only edit your own comments");

  return prisma.$transaction(async (tx) => {
    const updated = await tx.comment.update({
      where: { id: commentId },
      data: { body: body.trim(), updatedAt: new Date() },
      select: COMMENT_SELECT,
    });
    const thread = await tx.discussionThread.findFirst({
      where: {
        OR: [
          { rootCommentId: commentId },
          { rootComment: { replies: { some: { id: commentId } } } },
        ],
      },
      select: { id: true, chapterId: true },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "discussion.comment_edited",
      entityType: "comment",
      entityId: commentId,
    });
    const mentions = await recordMentions(tx, {
      workspaceId,
      commentId,
      actorId: userId,
      body,
      allowEveryone: ctx.settings.discussions.allowEveryoneMention,
      canUseEveryone: ctx.capabilities.has("discussion.moderate"),
    });
    if (mentions.newTargets.length > 0 && thread) {
      await queueCollaborationEvent(
        tx,
        activity.id,
        {
          event: "mention.created",
          workspaceId,
          actorId: userId,
          targets: mentions.newTargets,
          data: { threadId: thread.id, commentId, chapterId: thread.chapterId },
        },
        { idempotencyKey: `collab:mention:${commentId}:${activity.id}` },
      );
    }
    return mapComment(updated, false);
  });
}

export async function deleteDiscussionComment(
  workspaceId: string,
  userId: string,
  commentId: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  assertParticipant(ctx);
  const existing = await requireWorkspaceComment(workspaceId, commentId);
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
      type: "discussion.comment_deleted",
      entityType: "comment",
      entityId: commentId,
    });
  });
  return { id: commentId, deleted: true as const };
}

/** Reactions reuse the existing Like table + Comment.likeCount. */
export async function toggleReaction(workspaceId: string, userId: string, commentId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  assertParticipant(ctx);
  await requireWorkspaceComment(workspaceId, commentId);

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

/** Cross-workspace "mentions of me" for the collaboration dashboard. */
export async function listMyMentions(userId: string, query: PaginationQuery) {
  const { page, pageSize, skip, take } = getPagination(query);
  const where = {
    userId,
    comment: { status: "VISIBLE" as const },
    workspace: { archivedAt: null },
  };

  const [rows, total] = await Promise.all([
    prisma.discussionMention.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: {
        comment: { select: COMMENT_SELECT },
        workspace: {
          select: {
            id: true,
            book: { select: { title: true } },
            article: { select: { title: true } },
          },
        },
      },
    }),
    prisma.discussionMention.count({ where }),
  ]);

  const rootIds = rows.map((row) => row.comment.parentId ?? row.comment.id);
  const threads = await prisma.discussionThread.findMany({
    where: { rootCommentId: { in: rootIds } },
    select: { id: true, rootCommentId: true, chapterId: true },
  });
  const threadMap = new Map(threads.map((t) => [t.rootCommentId, t]));

  return paginatedResult(
    rows.map((row) => {
      const thread = threadMap.get(row.comment.parentId ?? row.comment.id);
      // A mention inside a Merge Request must open the request, not the
      // workspace discussion tab.
      const mergeRequestId =
        row.comment.targetType === "MERGE_REQUEST" ? row.comment.targetId : null;
      return {
        id: row.id,
        workspaceId: row.workspace.id,
        projectTitle: row.workspace.book?.title ?? row.workspace.article?.title ?? null,
        threadId: thread?.id ?? null,
        chapterId: thread?.chapterId ?? null,
        mergeRequestId,
        createdAt: row.createdAt.toISOString(),
        comment: mapComment(row.comment, false),
      };
    }),
    total,
    page,
    pageSize,
  );
}

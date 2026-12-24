import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { badRequest, conflict, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { contentRepository } from "@/server/content/content.repository";
import { generateSlug } from "@/lib/utils";
import type { PaginationQuery } from "@/types/api.types";
import type { z } from "@/server/core/validation";
import {
  getWorkspaceContext,
  MEMBER_USER_SELECT,
  membersWithCapability,
  recordActivity,
  requireCapability,
  requireWorkspaceChapter,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import type {
  createChapterSchema,
  setReviewersSchema,
  updateChapterSchema,
} from "./collaboration-content.schemas";
import { recordContribution } from "./contribution.service";

type CreateChapter = z.infer<typeof createChapterSchema>;
type UpdateChapter = z.infer<typeof updateChapterSchema>;

const CHAPTER_SELECT = {
  id: true,
  title: true,
  slug: true,
  orderIndex: true,
  status: true,
  isFreePreview: true,
  wordCount: true,
  publishedAt: true,
  updatedAt: true,
  collaboration: { select: { id: true, workflowStatus: true, description: true, updatedAt: true } },
  reviewers: { select: { id: true, user: { select: MEMBER_USER_SELECT } } },
  assignments: {
    where: { status: { notIn: ["CANCELLED", "COMPLETED"] as const } },
    select: {
      id: true,
      status: true,
      priority: true,
      deadline: true,
      assignee: { select: MEMBER_USER_SELECT },
    },
  },
  _count: { select: { revisions: true } },
} satisfies Prisma.ChapterSelect;

type ChapterRow = Prisma.ChapterGetPayload<{ select: typeof CHAPTER_SELECT }>;

/** Chapters created before collaboration existed have no overlay yet. */
function deriveWorkflow(row: ChapterRow): string {
  if (row.collaboration) return row.collaboration.workflowStatus;
  if (row.status === "PUBLISHED") return "PUBLISHED";
  if (row.status === "ARCHIVED") return "ARCHIVED";
  return row.wordCount > 0 ? "DRAFT" : "NOT_STARTED";
}

function mapChapter(row: ChapterRow) {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    orderIndex: row.orderIndex,
    status: row.status,
    workflowStatus: deriveWorkflow(row),
    description: row.collaboration?.description ?? null,
    isFreePreview: row.isFreePreview,
    wordCount: row.wordCount,
    revisionCount: row._count.revisions,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
    reviewers: row.reviewers.map((r) => ({ id: r.id, user: r.user })),
    assignments: row.assignments.map((a) => ({
      id: a.id,
      status: a.status,
      priority: a.priority,
      deadline: a.deadline?.toISOString() ?? null,
      assignee: a.assignee,
    })),
  };
}

export async function listWorkspaceChapters(
  workspaceId: string,
  userId: string,
  query: PaginationQuery & { workflowStatus?: string },
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const { page, pageSize, skip, take } = getPagination(query);

  if (!ctx.workspace.bookId) return paginatedResult([], 0, page, pageSize);

  const where: Prisma.ChapterWhereInput = {
    bookId: ctx.workspace.bookId,
    ...(query.workflowStatus
      ? { collaboration: { is: { workflowStatus: query.workflowStatus as never } } }
      : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.chapter.findMany({
      where,
      skip,
      take,
      orderBy: { orderIndex: "asc" },
      select: CHAPTER_SELECT,
    }),
    prisma.chapter.count({ where }),
  ]);
  return paginatedResult(rows.map(mapChapter), total, page, pageSize);
}

/** Full chapter payload for the collaborative editor. */
export async function getWorkspaceChapter(workspaceId: string, userId: string, chapterId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  await requireWorkspaceChapter(workspaceId, chapterId);

  const row = await prisma.chapter.findUnique({ where: { id: chapterId }, select: CHAPTER_SELECT });
  if (!row) throw notFound("Chapter not found");
  const full = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { content: true, contentText: true },
  });

  const canEdit =
    ctx.capabilities.has("content.edit") &&
    (ctx.settings.editing.directEditingEnabled || ctx.capabilities.has("mr.merge"));

  return {
    ...mapChapter(row),
    content: full?.content ?? null,
    contentText: full?.contentText ?? "",
    canEdit,
    capabilities: Array.from(ctx.capabilities),
    members: await prisma.workspaceMember.findMany({
      where: { workspaceId, status: "ACTIVE" },
      select: { id: true, builtinRole: true, user: { select: MEMBER_USER_SELECT } },
    }),
  };
}

async function uniqueChapterSlug(bookId: string, base: string): Promise<string> {
  const root = generateSlug(base) || generateSlug("chapter", true);
  if (!(await contentRepository.chapterSlugTaken(bookId, root))) return root;
  return generateSlug(base, true);
}

/**
 * Creates a REAL Chapter in the existing publishing model, plus its
 * collaboration overlay. Authorization is the workspace capability —
 * publishing still requires the platform's own publish permission.
 */
export async function createWorkspaceChapter(
  workspaceId: string,
  userId: string,
  input: CreateChapter,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "chapter.create");
  const bookId = ctx.workspace.bookId;
  if (!bookId) throw badRequest("Chapters are only available for book workspaces");

  const orderIndex = input.orderIndex ?? (await contentRepository.nextChapterOrder(bookId));
  const clash = await prisma.chapter.findFirst({
    where: { bookId, orderIndex },
    select: { id: true },
  });
  if (clash) throw conflict("Another chapter already uses this position", { field: "orderIndex" });

  const slug = await uniqueChapterSlug(bookId, input.title);
  const targets = await membersWithCapability(workspaceId, "chapter.assign");

  const created = await prisma.$transaction(async (tx) => {
    const chapter = await tx.chapter.create({
      data: {
        bookId,
        title: input.title,
        slug,
        orderIndex,
        content: {} as Prisma.InputJsonValue,
        contentText: "",
        wordCount: 0,
        status: "DRAFT",
        isFreePreview: input.isFreePreview,
      },
      select: { id: true, title: true, slug: true, orderIndex: true, updatedAt: true },
    });
    await tx.chapterCollaboration.create({
      data: {
        workspaceId,
        chapterId: chapter.id,
        workflowStatus: "DRAFT",
        description: input.description ?? null,
        createdById: userId,
      },
    });
    await recordContribution(tx, {
      workspaceId,
      userId,
      kind: "CHAPTER_CREATED",
      chapterId: chapter.id,
      sourceKey: `chapter-created:${chapter.id}`,
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "chapter.created",
      entityType: "chapter",
      entityId: chapter.id,
      payload: { title: chapter.title },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "chapter.created",
      workspaceId,
      actorId: userId,
      targets,
      data: { chapterId: chapter.id, title: chapter.title },
    });
    return chapter;
  });

  await contentRepository.syncBookWordCount(bookId);
  return created;
}

export async function updateWorkspaceChapter(
  workspaceId: string,
  userId: string,
  chapterId: string,
  input: UpdateChapter,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  const existing = await requireWorkspaceChapter(workspaceId, chapterId);

  // Approval decisions need review authority; everything else needs edit.
  if (input.workflowStatus === "APPROVED" || input.workflowStatus === "CHANGES_REQUESTED") {
    requireCapability(ctx, "review.approve");
  } else {
    requireCapability(ctx, "content.edit");
  }

  if (input.orderIndex !== undefined) {
    const clash = await prisma.chapter.findFirst({
      where: { bookId: existing.bookId, orderIndex: input.orderIndex, NOT: { id: chapterId } },
      select: { id: true },
    });
    if (clash)
      throw badRequest("Another chapter already uses this position", { field: "orderIndex" });
  }

  const targets = await membersWithCapability(workspaceId, "chapter.assign");

  await prisma.$transaction(async (tx) => {
    await tx.chapter.update({
      where: { id: chapterId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.orderIndex !== undefined ? { orderIndex: input.orderIndex } : {}),
        ...(input.isFreePreview !== undefined ? { isFreePreview: input.isFreePreview } : {}),
      },
    });
    await tx.chapterCollaboration.upsert({
      where: { chapterId },
      create: {
        workspaceId,
        chapterId,
        createdById: userId,
        workflowStatus: input.workflowStatus ?? "DRAFT",
        description: input.description ?? null,
      },
      update: {
        ...(input.workflowStatus !== undefined ? { workflowStatus: input.workflowStatus } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
      },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "chapter.status_changed",
      entityType: "chapter",
      entityId: chapterId,
      payload: { workflowStatus: input.workflowStatus ?? null, title: input.title ?? null },
    });
    if (input.workflowStatus) {
      await queueCollaborationEvent(tx, activity.id, {
        event: "chapter.status_changed",
        workspaceId,
        actorId: userId,
        targets,
        data: { chapterId, workflowStatus: input.workflowStatus },
      });
    }
  });

  return { id: chapterId, workflowStatus: input.workflowStatus ?? null };
}

export async function setChapterReviewers(
  workspaceId: string,
  userId: string,
  chapterId: string,
  input: z.infer<typeof setReviewersSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "chapter.assign");
  await requireWorkspaceChapter(workspaceId, chapterId);

  const uniqueIds = [...new Set(input.userIds)];
  if (uniqueIds.length > 0) {
    const members = await prisma.workspaceMember.findMany({
      where: { workspaceId, status: "ACTIVE", userId: { in: uniqueIds } },
      select: { userId: true },
    });
    if (members.length !== uniqueIds.length) throw badRequest("Reviewers must be active members");
  }

  await prisma.$transaction(async (tx) => {
    await tx.chapterReviewer.deleteMany({ where: { chapterId, workspaceId } });
    if (uniqueIds.length > 0) {
      await tx.chapterReviewer.createMany({
        data: uniqueIds.map((id) => ({ workspaceId, chapterId, userId: id })),
        skipDuplicates: true,
      });
    }
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "chapter.reviewers_updated",
      entityType: "chapter",
      entityId: chapterId,
      payload: { count: uniqueIds.length },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "chapter.reviewers_updated",
      workspaceId,
      actorId: userId,
      targets: uniqueIds,
      data: { chapterId },
    });
  });

  return { chapterId, reviewerIds: uniqueIds };
}

/** Workflow archive only — published content is never removed here (PRD §7). */
export async function archiveWorkspaceChapter(
  workspaceId: string,
  userId: string,
  chapterId: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "chapter.assign");
  const chapter = await requireWorkspaceChapter(workspaceId, chapterId);
  if (chapter.status === "PUBLISHED") {
    throw forbidden("Published chapters must go through the platform unpublish/withdrawal flow");
  }

  await prisma.$transaction(async (tx) => {
    await tx.chapterCollaboration.upsert({
      where: { chapterId },
      create: { workspaceId, chapterId, workflowStatus: "ARCHIVED", createdById: userId },
      update: { workflowStatus: "ARCHIVED" },
    });
    await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "chapter.archived",
      entityType: "chapter",
      entityId: chapterId,
    });
  });
  return { id: chapterId, workflowStatus: "ARCHIVED" as const };
}

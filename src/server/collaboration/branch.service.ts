import type { Prisma } from "@prisma/client";
import type { z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { badRequest, conflict, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { processDocument } from "@/server/editor/document.service";
import { contentRepository } from "@/server/content/content.repository";
import type { PaginationQuery } from "@/types/api.types";
import {
  getWorkspaceContext,
  MEMBER_USER_SELECT,
  membersWithCapability,
  recordActivity,
  requireCapability,
  requireWorkspaceChapter,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import { loadBranchTarget } from "./merge-engine.service";
import type { branchContentSchema, createBranchSchema } from "./collaboration-merge.schemas";

const BRANCH_INCLUDE = {
  createdBy: { select: MEMBER_USER_SELECT },
  chapter: { select: { id: true, title: true, orderIndex: true } },
  article: { select: { id: true, title: true } },
  mergeRequests: {
    select: { id: true, number: true, status: true },
    orderBy: { createdAt: "desc" as const },
    take: 1,
  },
} satisfies Prisma.DocumentBranchInclude;

type BranchRow = Prisma.DocumentBranchGetPayload<{ include: typeof BRANCH_INCLUDE }>;

function mapBranch(row: BranchRow) {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    status: row.status,
    wordCount: row.wordCount,
    chapterId: row.chapterId,
    articleId: row.articleId,
    document: row.chapter
      ? { kind: "CHAPTER" as const, id: row.chapter.id, title: row.chapter.title }
      : row.article
        ? { kind: "ARTICLE" as const, id: row.article.id, title: row.article.title }
        : null,
    baseUpdatedAt: row.baseUpdatedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
    mergeRequest: row.mergeRequests[0] ?? null,
  };
}

export async function listBranches(
  workspaceId: string,
  userId: string,
  query: PaginationQuery & { status?: string; mine?: boolean },
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const { page, pageSize, skip, take } = getPagination(query);

  const where: Prisma.DocumentBranchWhereInput = {
    workspaceId,
    ...(query.status ? { status: query.status as never } : {}),
    ...(query.mine ? { createdById: userId } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.documentBranch.findMany({
      where,
      skip,
      take,
      orderBy: { updatedAt: "desc" },
      include: BRANCH_INCLUDE,
    }),
    prisma.documentBranch.count({ where }),
  ]);
  return paginatedResult(rows.map(mapBranch), total, page, pageSize);
}

export async function createBranch(
  workspaceId: string,
  userId: string,
  input: z.infer<typeof createBranchSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "branch.create");
  if (!ctx.settings.editing.branchesEnabled) {
    throw forbidden("Branch-based contributions are disabled for this workspace");
  }

  if (input.chapterId) await requireWorkspaceChapter(workspaceId, input.chapterId);
  if (input.articleId && ctx.workspace.articleId !== input.articleId) {
    throw notFound("Article not found");
  }

  const duplicate = await prisma.documentBranch.findUnique({
    where: { workspaceId_name: { workspaceId, name: input.name } },
    select: { id: true },
  });
  if (duplicate) throw conflict("A branch with this name already exists");

  const target = await loadBranchTarget({
    chapterId: input.chapterId ?? null,
    articleId: input.articleId ?? null,
  });
  const processed = processDocument(target.content);
  const targets = await membersWithCapability(workspaceId, "mr.review");

  const branch = await prisma.$transaction(async (tx) => {
    const created = await tx.documentBranch.create({
      data: {
        workspaceId,
        chapterId: input.chapterId ?? null,
        articleId: input.articleId ?? null,
        name: input.name,
        title: input.title ?? target.title,
        content: processed.content as unknown as Prisma.InputJsonValue,
        contentText: processed.contentText,
        wordCount: processed.wordCount,
        baseContent: target.content as Prisma.InputJsonValue,
        baseUpdatedAt: target.updatedAt,
        createdById: userId,
      },
      include: BRANCH_INCLUDE,
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "branch.created",
      entityType: "branch",
      entityId: created.id,
      payload: { name: created.name, chapterId: created.chapterId, articleId: created.articleId },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "branch.created",
      workspaceId,
      actorId: userId,
      targets,
      data: { branchId: created.id, name: created.name, chapterId: created.chapterId },
    });
    return created;
  });

  return mapBranch(branch);
}

async function requireBranch(workspaceId: string, branchId: string) {
  const branch = await prisma.documentBranch.findFirst({ where: { id: branchId, workspaceId } });
  if (!branch) throw notFound("Branch not found");
  return branch;
}

export async function getBranch(workspaceId: string, userId: string, branchId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const branch = await requireBranch(workspaceId, branchId);
  const row = await prisma.documentBranch.findUnique({
    where: { id: branchId },
    include: BRANCH_INCLUDE,
  });
  if (!row) throw notFound("Branch not found");

  const target = await loadBranchTarget(branch);
  const editable =
    branch.createdById === userId && (branch.status === "ACTIVE" || branch.status === "SUBMITTED");

  return {
    ...mapBranch(row),
    content: branch.content,
    contentText: branch.contentText,
    targetTitle: target.title,
    targetUpdatedAt: target.updatedAt.toISOString(),
    targetChanged: target.updatedAt.getTime() !== branch.baseUpdatedAt.getTime(),
    canEdit: editable,
    canSubmit: editable && !row.mergeRequests[0],
    capabilities: Array.from(ctx.capabilities),
  };
}

export async function saveBranchContent(
  workspaceId: string,
  userId: string,
  branchId: string,
  input: z.infer<typeof branchContentSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.edit");
  const branch = await requireBranch(workspaceId, branchId);
  if (branch.createdById !== userId) throw forbidden("Only the branch author can edit this branch");
  if (branch.status === "MERGED" || branch.status === "ABANDONED") {
    throw conflict("This branch is closed");
  }

  if (input.expectedUpdatedAt) {
    const expected = new Date(input.expectedUpdatedAt).getTime();
    if (Number.isFinite(expected) && expected !== branch.updatedAt.getTime()) {
      throw conflict("This branch was modified elsewhere. Reload to continue.", {
        updatedAt: branch.updatedAt.toISOString(),
      });
    }
  }

  const processed = processDocument(input.content);
  const updated = await prisma.documentBranch.update({
    where: { id: branchId },
    data: {
      content: processed.content as unknown as Prisma.InputJsonValue,
      contentText: processed.contentText,
      wordCount: processed.wordCount,
      ...(input.title ? { title: input.title } : {}),
    },
    select: { id: true, wordCount: true, updatedAt: true },
  });

  return {
    branchId: updated.id,
    wordCount: updated.wordCount,
    savedAt: updated.updatedAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function abandonBranch(workspaceId: string, userId: string, branchId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  const branch = await requireBranch(workspaceId, branchId);
  if (branch.createdById !== userId && !ctx.capabilities.has("members.manage")) {
    throw forbidden("Only the branch author or a manager can abandon this branch");
  }
  if (branch.status === "MERGED") throw conflict("A merged branch cannot be abandoned");

  const openRequest = await prisma.mergeRequest.findFirst({
    where: { branchId, status: { notIn: ["MERGED", "CLOSED", "REJECTED"] } },
    select: { id: true },
  });
  if (openRequest) throw conflict("Close the open Merge Request first");

  await prisma.$transaction(async (tx) => {
    await tx.documentBranch.update({ where: { id: branchId }, data: { status: "ABANDONED" } });
    await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "branch.abandoned",
      entityType: "branch",
      entityId: branchId,
    });
  });
  return { id: branchId, status: "ABANDONED" as const };
}

/** Keeps the book's denormalised word count honest after a merge. */
export async function syncBookWords(bookId: string | null): Promise<void> {
  if (bookId) await contentRepository.syncBookWordCount(bookId);
}

export function assertDocumentTarget(input: { chapterId?: string; articleId?: string }): void {
  if (!input.chapterId && !input.articleId) throw badRequest("A branch needs a target document");
}

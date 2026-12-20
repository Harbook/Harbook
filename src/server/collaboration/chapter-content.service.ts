import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { conflict, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { contentRepository } from "@/server/content/content.repository";
import { processDocument } from "@/server/editor/document.service";
import { SNAPSHOT_EVERY_N_SAVES } from "@/config/constants";
import type { PaginationQuery } from "@/types/api.types";
import {
  getWorkspaceContext,
  MEMBER_USER_SELECT,
  recordActivity,
  requireCapability,
  requireWorkspaceChapter,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import { recordContribution } from "./contribution.service";

/** Direct-edit policy is enforced here, not only in the UI (PRD §16). */
function assertEditable(ctx: Awaited<ReturnType<typeof getWorkspaceContext>>): void {
  requireCapability(ctx, "content.edit");
  const canBypass = ctx.capabilities.has("mr.merge");
  if (!ctx.settings.editing.directEditingEnabled && !canBypass) {
    throw forbidden(
      "Direct editing is disabled for this workspace. Contributions must go through a Merge Request.",
    );
  }
  // CHANGE (M3): now that the merge engine exists, the mandatory-MR policy
  // is actually enforced instead of only being stored.
  if (ctx.settings.editing.mergeRequestsRequired && !canBypass) {
    throw forbidden(
      "This workspace requires a Merge Request. Create a branch and submit your changes for review.",
    );
  }
}

async function nextVersion(chapterId: string): Promise<number> {
  const aggregate = await prisma.chapterRevision.aggregate({
    where: { chapterId },
    _max: { version: true },
  });
  return (aggregate._max.version ?? 0) + 1;
}

/** Revisions are immutable history — never pruned (PRD rule 14). */
async function snapshot(
  tx: Prisma.TransactionClient,
  input: {
    workspaceId: string;
    chapterId: string;
    userId: string;
    note?: string | null;
    content: Prisma.InputJsonValue;
    contentText: string;
    wordCount: number;
  },
) {
  const version = await nextVersion(input.chapterId);
  const revision = await tx.chapterRevision.create({
    data: {
      workspaceId: input.workspaceId,
      chapterId: input.chapterId,
      version,
      content: input.content,
      contentText: input.contentText,
      wordCount: input.wordCount,
      note: input.note?.trim() || null,
      createdById: input.userId,
    },
    select: { id: true, version: true, createdAt: true },
  });
  await recordContribution(tx, {
    workspaceId: input.workspaceId,
    userId: input.userId,
    kind: "REVISION",
    chapterId: input.chapterId,
    chapterRevisionId: revision.id,
    wordCount: input.wordCount,
    sourceKey: `chapter-revision:${revision.id}`,
  });
  const activity = await recordActivity(tx, {
    workspaceId: input.workspaceId,
    actorId: input.userId,
    type: "chapter.revision_created",
    entityType: "chapter",
    entityId: input.chapterId,
    payload: { version, note: revision.id ? (input.note ?? null) : null },
  });
  const reviewers = await tx.chapterReviewer.findMany({
    where: { chapterId: input.chapterId },
    select: { userId: true },
  });
  await queueCollaborationEvent(tx, activity.id, {
    event: "chapter.revision_created",
    workspaceId: input.workspaceId,
    actorId: input.userId,
    targets: reviewers.map((r) => r.userId),
    data: { chapterId: input.chapterId, version },
  });
  return revision;
}

export interface ChapterAutosaveResult {
  chapterId: string;
  wordCount: number;
  savedAt: string;
  updatedAt: string;
  snapshotVersion: number | null;
}

/**
 * Server-authoritative collaborative autosave: sanitizes the document,
 * recomputes text/word count, detects concurrent edits via expectedUpdatedAt,
 * and snapshots every N saves. Mirrors the single-writer editor contract.
 */
export async function saveChapterContent(
  workspaceId: string,
  userId: string,
  chapterId: string,
  input: { content: unknown; title?: string; expectedUpdatedAt?: string },
): Promise<ChapterAutosaveResult> {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  assertEditable(ctx);
  const chapter = await requireWorkspaceChapter(workspaceId, chapterId);

  if (input.expectedUpdatedAt) {
    const expected = new Date(input.expectedUpdatedAt).getTime();
    if (Number.isFinite(expected) && expected !== chapter.updatedAt.getTime()) {
      throw conflict("This chapter was modified elsewhere. Reload to continue.", {
        updatedAt: chapter.updatedAt.toISOString(),
      });
    }
  }

  const processed = processDocument(input.content);
  const overlay = await prisma.chapterCollaboration.findUnique({
    where: { chapterId },
    select: { saveCount: true },
  });
  const saveCount = (overlay?.saveCount ?? 0) + 1;
  const shouldSnapshot = saveCount % SNAPSHOT_EVERY_N_SAVES === 0;

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.chapter.update({
      where: { id: chapterId },
      data: {
        content: processed.content as unknown as Prisma.InputJsonValue,
        contentText: processed.contentText,
        wordCount: processed.wordCount,
        ...(input.title ? { title: input.title } : {}),
      },
      select: { id: true, wordCount: true, updatedAt: true },
    });
    await tx.chapterCollaboration.upsert({
      where: { chapterId },
      create: {
        workspaceId,
        chapterId,
        workflowStatus: "IN_PROGRESS",
        saveCount,
        createdById: userId,
      },
      update: { saveCount, workflowStatus: { set: "IN_PROGRESS" } },
    });

    let snapshotVersion: number | null = null;
    if (shouldSnapshot) {
      const revision = await snapshot(tx, {
        workspaceId,
        chapterId,
        userId,
        note: "Autosave",
        content: processed.content as unknown as Prisma.InputJsonValue,
        contentText: processed.contentText,
        wordCount: processed.wordCount,
      });
      snapshotVersion = revision.version;
    }
    return { ...updated, snapshotVersion };
  });

  await contentRepository.syncBookWordCount(chapter.bookId);
  return {
    chapterId: result.id,
    wordCount: result.wordCount,
    savedAt: result.updatedAt.toISOString(),
    updatedAt: result.updatedAt.toISOString(),
    snapshotVersion: result.snapshotVersion,
  };
}

export async function createChapterSnapshot(
  workspaceId: string,
  userId: string,
  chapterId: string,
  note?: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  assertEditable(ctx);
  await requireWorkspaceChapter(workspaceId, chapterId);
  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { content: true, contentText: true, wordCount: true },
  });
  if (!chapter) throw notFound("Chapter not found");

  return prisma.$transaction((tx) =>
    snapshot(tx, {
      workspaceId,
      chapterId,
      userId,
      note: note ?? "Manual snapshot",
      content: chapter.content as Prisma.InputJsonValue,
      contentText: chapter.contentText,
      wordCount: chapter.wordCount,
    }),
  );
}

export async function listChapterRevisions(
  workspaceId: string,
  userId: string,
  chapterId: string,
  query: PaginationQuery,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  await requireWorkspaceChapter(workspaceId, chapterId);

  const { page, pageSize, skip, take } = getPagination(query);
  const [rows, total] = await Promise.all([
    prisma.chapterRevision.findMany({
      where: { chapterId },
      skip,
      take,
      orderBy: { version: "desc" },
      select: {
        id: true,
        version: true,
        wordCount: true,
        note: true,
        createdAt: true,
        createdBy: { select: MEMBER_USER_SELECT },
      },
    }),
    prisma.chapterRevision.count({ where: { chapterId } }),
  ]);
  return paginatedResult(
    rows.map((r) => ({
      id: r.id,
      version: r.version,
      wordCount: r.wordCount,
      note: r.note,
      createdAt: r.createdAt.toISOString(),
      createdBy: r.createdBy,
    })),
    total,
    page,
    pageSize,
  );
}

/** Restoration creates a NEW revision — history is never rewritten. */
export async function restoreChapterRevision(
  workspaceId: string,
  userId: string,
  chapterId: string,
  version: number,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  assertEditable(ctx);
  const chapter = await requireWorkspaceChapter(workspaceId, chapterId);

  const revision = await prisma.chapterRevision.findUnique({
    where: { chapterId_version: { chapterId, version } },
  });
  if (!revision) throw notFound("Revision not found");

  const current = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { content: true, contentText: true, wordCount: true },
  });
  if (!current) throw notFound("Chapter not found");

  const updated = await prisma.$transaction(async (tx) => {
    await snapshot(tx, {
      workspaceId,
      chapterId,
      userId,
      note: `Before restoring v${version}`,
      content: current.content as Prisma.InputJsonValue,
      contentText: current.contentText,
      wordCount: current.wordCount,
    });
    const row = await tx.chapter.update({
      where: { id: chapterId },
      data: {
        content: revision.content as Prisma.InputJsonValue,
        contentText: revision.contentText,
        wordCount: revision.wordCount,
      },
      select: {
        id: true,
        title: true,
        content: true,
        contentText: true,
        wordCount: true,
        updatedAt: true,
      },
    });
    await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "chapter.revision_restored",
      entityType: "chapter",
      entityId: chapterId,
      payload: { version },
    });
    return row;
  });

  await contentRepository.syncBookWordCount(chapter.bookId);
  return {
    id: updated.id,
    title: updated.title,
    content: updated.content,
    contentText: updated.contentText,
    wordCount: updated.wordCount,
    updatedAt: updated.updatedAt.toISOString(),
  };
}

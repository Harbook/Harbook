import type { Prisma, WithdrawalStatus } from "@prisma/client";
import type { z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { badRequest, conflict, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { PaginationQuery } from "@/types/api.types";
import { WITHDRAWAL_OPEN_STATUSES } from "@/config/collaboration";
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
  createWithdrawalSchema,
  reviewWithdrawalSchema,
} from "./collaboration-withdrawal.schemas";

const OPEN = WITHDRAWAL_OPEN_STATUSES as unknown as WithdrawalStatus[];
const TERMINAL: WithdrawalStatus[] = ["REJECTED", "CANCELLED", "COMPLETED"];

const REQUEST_INCLUDE = {
  requester: { select: MEMBER_USER_SELECT },
  reviewedBy: { select: MEMBER_USER_SELECT },
  chapter: { select: { id: true, title: true, status: true, orderIndex: true } },
  contribution: {
    select: {
      id: true,
      kind: true,
      userId: true,
      wordCount: true,
      voidedAt: true,
      mergeRequestId: true,
      user: { select: MEMBER_USER_SELECT },
    },
  },
} satisfies Prisma.WithdrawalRequestInclude;

type RequestRow = Prisma.WithdrawalRequestGetPayload<{ include: typeof REQUEST_INCLUDE }>;

function mapRequest(row: RequestRow) {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    reason: row.reason,
    targetSummary: row.targetSummary,
    mergedAtRequest: row.mergedAtRequest,
    reviewNote: row.reviewNote,
    resolutionSummary: row.resolutionSummary,
    requester: row.requester,
    reviewedBy: row.reviewedBy,
    chapter: row.chapter,
    contribution: row.contribution
      ? {
          id: row.contribution.id,
          kind: row.contribution.kind,
          wordCount: row.contribution.wordCount,
          voided: row.contribution.voidedAt !== null,
          merged: row.contribution.mergeRequestId !== null,
          user: row.contribution.user,
        }
      : null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function requireRequest(workspaceId: string, requestId: string) {
  const row = await prisma.withdrawalRequest.findFirst({
    where: { id: requestId, workspaceId },
    include: REQUEST_INCLUDE,
  });
  if (!row) throw notFound("Withdrawal request not found");
  return row;
}

export async function listWithdrawals(
  workspaceId: string,
  userId: string,
  query: PaginationQuery & { status?: string; type?: string; mine?: boolean },
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const { page, pageSize, skip, take } = getPagination(query);

  // Non-reviewers only see their own requests.
  const canReview = ctx.capabilities.has("withdrawal.review");
  const where: Prisma.WithdrawalRequestWhereInput = {
    workspaceId,
    ...(query.status ? { status: query.status as WithdrawalStatus } : {}),
    ...(query.type ? { type: query.type as never } : {}),
    ...(!canReview || query.mine ? { requesterId: userId } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.withdrawalRequest.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: REQUEST_INCLUDE,
    }),
    prisma.withdrawalRequest.count({ where }),
  ]);
  return paginatedResult(rows.map(mapRequest), total, page, pageSize);
}

/**
 * What completion would actually do — computed live so the reviewer never
 * approves a blind action. Published content is always a hard block.
 */
async function executionPreview(row: RequestRow) {
  const effects: string[] = [];
  let blockingReason: string | null = null;

  if (row.type === "CONTRIBUTION") {
    if (!row.contribution) {
      blockingReason = "missingContribution";
    } else {
      if (!row.contribution.voidedAt) effects.push("voidLedger");
      effects.push("hideCredits");
      if (row.contribution.mergeRequestId) effects.push("keepMergedContent");
    }
  } else {
    if (!row.chapter) {
      blockingReason = "missingChapter";
    } else if (row.chapter.status === "PUBLISHED") {
      // PRD §7: removing published content follows the platform's own rules.
      blockingReason = "publishedChapter";
    } else {
      effects.push("archiveWorkflow", "cancelAssignments", "hideChapterCredits");
    }
  }

  return { effects, blockingReason, canComplete: blockingReason === null };
}

export async function getWithdrawal(workspaceId: string, userId: string, requestId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const row = await requireRequest(workspaceId, requestId);

  const canReview = ctx.capabilities.has("withdrawal.review");
  if (!canReview && row.requesterId !== userId) throw notFound("Withdrawal request not found");

  const reviews = await prisma.withdrawalRequestReview.findMany({
    where: { requestId },
    orderBy: { createdAt: "asc" },
    include: { reviewer: { select: MEMBER_USER_SELECT } },
  });
  const preview = await executionPreview(row);

  return {
    request: mapRequest(row),
    reviews: reviews.map((review) => ({
      id: review.id,
      decision: review.decision,
      note: review.note,
      reviewer: review.reviewer,
      createdAt: review.createdAt.toISOString(),
    })),
    execution: preview,
    viewer: {
      isRequester: row.requesterId === userId,
      canReview,
      canCancel:
        row.requesterId === userId && !TERMINAL.includes(row.status) && row.status !== "APPROVED",
      canComplete: canReview && row.status === "APPROVED" && preview.canComplete,
    },
  };
}

export async function createWithdrawal(
  workspaceId: string,
  userId: string,
  input: z.infer<typeof createWithdrawalSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");

  let targetSummary: string;
  let mergedAtRequest = false;

  if (input.type === "CONTRIBUTION") {
    const contribution = await prisma.contributionRecord.findFirst({
      where: { id: input.contributionId!, workspaceId },
      include: { chapter: { select: { title: true } } },
    });
    if (!contribution) throw notFound("Contribution not found");
    // PRD §7: nobody may withdraw somebody else's contribution.
    if (contribution.userId !== userId) {
      throw forbidden("You can only withdraw your own contributions");
    }
    if (contribution.voidedAt) throw conflict("This contribution is already voided");

    const open = await prisma.withdrawalRequest.findFirst({
      where: { workspaceId, contributionId: contribution.id, status: { in: OPEN } },
      select: { id: true },
    });
    if (open) throw conflict("A withdrawal request is already open for this contribution");

    mergedAtRequest = contribution.mergeRequestId !== null;
    targetSummary = `${contribution.kind}${contribution.chapter ? ` · ${contribution.chapter.title}` : ""}`;
  } else {
    const chapter = await requireWorkspaceChapter(workspaceId, input.chapterId!);
    const overlay = await prisma.chapterCollaboration.findUnique({
      where: { chapterId: chapter.id },
      select: { workflowStatus: true },
    });
    if (overlay?.workflowStatus === "ARCHIVED") throw conflict("This chapter is already archived");

    const assigned = await prisma.chapterAssignment.findFirst({
      where: {
        workspaceId,
        chapterId: chapter.id,
        assigneeId: userId,
        status: { notIn: ["COMPLETED", "CANCELLED"] },
      },
      select: { id: true },
    });
    if (!ctx.isOwner && !ctx.capabilities.has("chapter.assign") && !assigned) {
      throw forbidden(
        "Only a manager, the owner or an assigned contributor can withdraw a chapter",
      );
    }

    const open = await prisma.withdrawalRequest.findFirst({
      where: { workspaceId, chapterId: chapter.id, status: { in: OPEN } },
      select: { id: true },
    });
    if (open) throw conflict("A withdrawal request is already open for this chapter");

    const full = await prisma.chapter.findUnique({
      where: { id: chapter.id },
      select: { title: true },
    });
    mergedAtRequest = chapter.status === "PUBLISHED";
    targetSummary = `${full?.title ?? chapter.id} · ${chapter.status}`;
  }

  const reviewers = await membersWithCapability(workspaceId, "withdrawal.review");

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.withdrawalRequest.create({
      data: {
        workspaceId,
        type: input.type,
        requesterId: userId,
        chapterId: input.chapterId ?? null,
        contributionId: input.contributionId ?? null,
        reason: input.reason.trim(),
        targetSummary,
        mergedAtRequest,
      },
      include: REQUEST_INCLUDE,
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "withdrawal.created",
      entityType: "withdrawal",
      entityId: row.id,
      payload: { type: row.type, targetSummary, mergedAtRequest },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "withdrawal.created",
      workspaceId,
      actorId: userId,
      targets: [...new Set([...reviewers, ctx.workspace.ownerId])],
      data: { requestId: row.id, withdrawalType: row.type, chapterId: row.chapterId },
    });
    return row;
  });

  return mapRequest(created);
}

const ACTION_STATUS: Record<string, WithdrawalStatus | null> = {
  START_REVIEW: "UNDER_REVIEW",
  REQUEST_INFO: null,
  APPROVE: "APPROVED",
  REJECT: "REJECTED",
};

const ACTION_ACTIVITY: Record<string, string> = {
  START_REVIEW: "withdrawal.review_started",
  REQUEST_INFO: "withdrawal.info_requested",
  APPROVE: "withdrawal.approved",
  REJECT: "withdrawal.rejected",
};

export async function reviewWithdrawal(
  workspaceId: string,
  userId: string,
  requestId: string,
  input: z.infer<typeof reviewWithdrawalSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "withdrawal.review");
  const row = await requireRequest(workspaceId, requestId);
  if (TERMINAL.includes(row.status)) throw conflict("This request is already closed");
  if (row.status === "APPROVED" && input.action !== "REJECT") {
    throw conflict("An approved request can only be rejected or completed");
  }
  if (input.action === "REQUEST_INFO" && !input.note?.trim()) {
    throw badRequest("Describe what information you need", { field: "note" });
  }

  const nextStatus = ACTION_STATUS[input.action];

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.withdrawalRequest.update({
      where: { id: requestId },
      data: {
        ...(nextStatus ? { status: nextStatus } : {}),
        reviewedById: userId,
        reviewedAt: new Date(),
        reviewNote: input.note?.trim() || null,
      },
      include: REQUEST_INCLUDE,
    });
    await tx.withdrawalRequestReview.create({
      data: {
        requestId,
        reviewerId: userId,
        decision: input.action as never,
        note: input.note?.trim() || null,
      },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: ACTION_ACTIVITY[input.action]!,
      entityType: "withdrawal",
      entityId: requestId,
      payload: { action: input.action, note: input.note ?? null },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "withdrawal.reviewed",
      workspaceId,
      actorId: userId,
      targets: [row.requesterId],
      data: { requestId, action: input.action, chapterId: row.chapterId },
    });
    return result;
  });

  return mapRequest(updated);
}

export async function cancelWithdrawal(
  workspaceId: string,
  userId: string,
  requestId: string,
  note?: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  const row = await requireRequest(workspaceId, requestId);
  if (row.requesterId !== userId) throw forbidden("Only the requester can cancel this request");
  if (TERMINAL.includes(row.status) || row.status === "APPROVED") {
    throw conflict("This request can no longer be cancelled");
  }

  const reviewers = await membersWithCapability(workspaceId, "withdrawal.review");

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.withdrawalRequest.update({
      where: { id: requestId },
      data: { status: "CANCELLED", reviewNote: note?.trim() || null },
      include: REQUEST_INCLUDE,
    });
    await tx.withdrawalRequestReview.create({
      data: { requestId, reviewerId: userId, decision: "CANCEL", note: note?.trim() || null },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "withdrawal.cancelled",
      entityType: "withdrawal",
      entityId: requestId,
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "withdrawal.cancelled",
      workspaceId,
      actorId: userId,
      targets: [...new Set([...reviewers, ctx.workspace.ownerId])],
      data: { requestId },
    });
    return result;
  });

  return mapRequest(updated);
}

/**
 * Executes an APPROVED withdrawal. Every effect is additive/reversible:
 * ledger rows are voided, credits are hidden, workflow is archived.
 * Revisions, merged content and published status are NEVER touched.
 */
export async function completeWithdrawal(workspaceId: string, userId: string, requestId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "withdrawal.review");
  const row = await requireRequest(workspaceId, requestId);
  if (row.status !== "APPROVED") throw conflict("Only an approved request can be completed");

  const preview = await executionPreview(row);
  if (!preview.canComplete) {
    throw forbidden(
      preview.blockingReason === "publishedChapter"
        ? "Unpublish this chapter from the platform publishing controls first, then complete the withdrawal."
        : "The target of this request no longer exists.",
    );
  }

  const done: string[] = [];
  const affected = new Set<string>([row.requesterId, ctx.workspace.ownerId]);
  if (row.contribution) affected.add(row.contribution.userId);

  const updated = await prisma.$transaction(async (tx) => {
    if (row.type === "CONTRIBUTION" && row.contribution) {
      if (!row.contribution.voidedAt) {
        await tx.contributionRecord.update({
          where: { id: row.contribution.id },
          data: {
            voidedAt: new Date(),
            voidedById: userId,
            voidReason: `Withdrawal request ${row.id}`,
          },
        });
        done.push("voidLedger");
      }
      await tx.contributorCredit.updateMany({
        where: {
          workspaceId,
          userId: row.contribution.userId,
          withdrawnAt: null,
          ...(row.chapterId ? { OR: [{ chapterId: row.chapterId }, { chapterId: null }] } : {}),
        },
        data: { withdrawnAt: new Date(), isPublic: false },
      });
      done.push("hideCredits");
      if (row.contribution.mergeRequestId) done.push("keepMergedContent");
    }

    if (row.type === "CHAPTER" && row.chapter) {
      await tx.chapterCollaboration.upsert({
        where: { chapterId: row.chapter.id },
        create: {
          workspaceId,
          chapterId: row.chapter.id,
          workflowStatus: "ARCHIVED",
          createdById: userId,
        },
        update: { workflowStatus: "ARCHIVED" },
      });
      done.push("archiveWorkflow");

      const cancelled = await tx.chapterAssignment.updateMany({
        where: {
          workspaceId,
          chapterId: row.chapter.id,
          status: { notIn: ["COMPLETED", "CANCELLED"] },
        },
        data: { status: "CANCELLED" },
      });
      if (cancelled.count > 0) done.push(`cancelAssignments:${cancelled.count}`);

      await tx.contributorCredit.updateMany({
        where: { workspaceId, chapterId: row.chapter.id, withdrawnAt: null },
        data: { withdrawnAt: new Date(), isPublic: false },
      });
      done.push("hideChapterCredits");
    }

    const result = await tx.withdrawalRequest.update({
      where: { id: requestId },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        resolutionSummary: done.join(", "),
      },
      include: REQUEST_INCLUDE,
    });
    await tx.withdrawalRequestReview.create({
      data: { requestId, reviewerId: userId, decision: "COMPLETE", note: done.join(", ") },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "withdrawal.completed",
      entityType: "withdrawal",
      entityId: requestId,
      payload: { effects: done, chapterId: row.chapterId },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "withdrawal.completed",
      workspaceId,
      actorId: userId,
      targets: [...affected],
      data: { requestId, chapterId: row.chapterId, effects: done },
    });
    return result;
  });

  return { request: mapRequest(updated), effects: done };
}

/** Cross-workspace list of the viewer's own requests. */
export async function listMyWithdrawals(userId: string, query: PaginationQuery) {
  const { page, pageSize, skip, take } = getPagination(query);
  const where: Prisma.WithdrawalRequestWhereInput = {
    requesterId: userId,
    workspace: { archivedAt: null },
  };
  const [rows, total] = await Promise.all([
    prisma.withdrawalRequest.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: {
        ...REQUEST_INCLUDE,
        workspace: {
          select: {
            id: true,
            book: { select: { title: true } },
            article: { select: { title: true } },
          },
        },
      },
    }),
    prisma.withdrawalRequest.count({ where }),
  ]);
  return paginatedResult(
    rows.map((row) => ({
      ...mapRequest(row),
      workspaceId: row.workspaceId,
      projectTitle: row.workspace.book?.title ?? row.workspace.article?.title ?? null,
    })),
    total,
    page,
    pageSize,
  );
}

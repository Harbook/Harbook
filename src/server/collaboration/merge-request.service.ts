import { Prisma, type MergeRequestStatus, type ReviewDecision } from "@prisma/client";
import type { z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { badRequest, conflict, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { processDocument } from "@/server/editor/document.service";
import { readingTimeMinutes } from "@/lib/format";
import type { PaginationQuery } from "@/types/api.types";
import {
  getWorkspaceContext,
  MEMBER_USER_SELECT,
  membersWithCapability,
  recordActivity,
  requireCapability,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import { compactDiff, diffDocuments } from "./merge-diff";
import {
  computeMergePlan,
  loadBranchTarget,
  resolvePlan,
  sanitizeSingleNode,
} from "./merge-engine.service";
import { syncBookWords } from "./branch.service";
import type {
  createMergeRequestSchema,
  resolveConflictSchema,
  reviewMergeRequestSchema,
} from "./collaboration-merge.schemas";
import { recordContribution } from "./contribution.service";

const MR_INCLUDE = {
  author: { select: MEMBER_USER_SELECT },
  mergedBy: { select: MEMBER_USER_SELECT },
  branch: {
    select: {
      id: true,
      name: true,
      title: true,
      status: true,
      wordCount: true,
      chapterId: true,
      articleId: true,
      createdById: true,
      chapter: { select: { id: true, title: true } },
      article: { select: { id: true, title: true } },
    },
  },
  reviewers: { include: { user: { select: MEMBER_USER_SELECT } } },
  approvals: { include: { reviewer: { select: MEMBER_USER_SELECT } } },
  _count: { select: { conflicts: true } },
} satisfies Prisma.MergeRequestInclude;

type MrRow = Prisma.MergeRequestGetPayload<{ include: typeof MR_INCLUDE }>;

const TERMINAL: MergeRequestStatus[] = ["MERGED", "CLOSED", "REJECTED"];

function approvalStats(row: MrRow, allowSelfApproval: boolean) {
  const counted = row.approvals.filter(
    (approval) => allowSelfApproval || approval.reviewerId !== row.authorId,
  );
  return {
    approvals: counted.filter((a) => a.decision === "APPROVED").length,
    changesRequested: counted.filter((a) => a.decision === "CHANGES_REQUESTED").length,
    rejected: counted.filter((a) => a.decision === "REJECTED").length,
    required: row.requiredApprovals,
  };
}

function mapMergeRequest(row: MrRow, allowSelfApproval: boolean) {
  const stats = approvalStats(row, allowSelfApproval);
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    description: row.description,
    status: row.status,
    requiredApprovals: row.requiredApprovals,
    approvals: stats.approvals,
    approvalsSatisfied: stats.approvals >= row.requiredApprovals,
    changesRequested: stats.changesRequested,
    conflictCount: row._count.conflicts,
    baseUpdatedAt: row.baseUpdatedAt.toISOString(),
    mergedAt: row.mergedAt?.toISOString() ?? null,
    closedAt: row.closedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    author: row.author,
    mergedBy: row.mergedBy,
    branch: {
      id: row.branch.id,
      name: row.branch.name,
      title: row.branch.title,
      status: row.branch.status,
      wordCount: row.branch.wordCount,
      document: row.branch.chapter
        ? { kind: "CHAPTER" as const, id: row.branch.chapter.id, title: row.branch.chapter.title }
        : row.branch.article
          ? { kind: "ARTICLE" as const, id: row.branch.article.id, title: row.branch.article.title }
          : null,
    },
    reviewers: row.reviewers.map((reviewer) => reviewer.user),
    decisions: row.approvals.map((approval) => ({
      decision: approval.decision,
      note: approval.note,
      reviewer: approval.reviewer,
      updatedAt: approval.updatedAt.toISOString(),
    })),
  };
}

async function requireMergeRequest(workspaceId: string, mrId: string) {
  const row = await prisma.mergeRequest.findFirst({
    where: { id: mrId, workspaceId },
    include: MR_INCLUDE,
  });
  if (!row) throw notFound("Merge Request not found");
  return row;
}

export async function createMergeRequest(
  workspaceId: string,
  userId: string,
  input: z.infer<typeof createMergeRequestSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "mr.create");
  if (!ctx.settings.editing.branchesEnabled) {
    throw forbidden("Branch-based contributions are disabled for this workspace");
  }

  const branch = await prisma.documentBranch.findFirst({
    where: { id: input.branchId, workspaceId },
  });
  if (!branch) throw notFound("Branch not found");
  if (branch.createdById !== userId && !ctx.capabilities.has("members.manage")) {
    throw forbidden("Only the branch author can open a Merge Request");
  }
  if (branch.status === "MERGED" || branch.status === "ABANDONED") {
    throw conflict("This branch is closed");
  }
  if (!branch.contentText.trim()) throw badRequest("The branch has no content to merge");

  const existing = await prisma.mergeRequest.findFirst({
    where: { branchId: branch.id, status: { notIn: TERMINAL } },
    select: { id: true },
  });
  if (existing) throw conflict("This branch already has an open Merge Request");

  const reviewerIds = [...new Set(input.reviewerIds)].filter((id) => id !== userId);
  if (reviewerIds.length > 0) {
    const members = await prisma.workspaceMember.findMany({
      where: { workspaceId, status: "ACTIVE", userId: { in: reviewerIds } },
      select: { userId: true },
    });
    if (members.length !== reviewerIds.length) throw badRequest("Reviewers must be active members");
  }

  const target = await loadBranchTarget(branch);
  const fallbackReviewers = await membersWithCapability(workspaceId, "mr.review");
  const targets = [...new Set([...reviewerIds, ...fallbackReviewers])];

  const created = await prisma.$transaction(async (tx) => {
    const aggregate = await tx.mergeRequest.aggregate({
      where: { workspaceId },
      _max: { number: true },
    });
    const row = await tx.mergeRequest.create({
      data: {
        workspaceId,
        branchId: branch.id,
        number: (aggregate._max.number ?? 0) + 1,
        title: input.title,
        description: input.description ?? null,
        status: input.draft ? "DRAFT" : "OPEN",
        authorId: userId,
        requiredApprovals: ctx.settings.review.approvalsRequired,
        baseUpdatedAt: target.updatedAt,
        reviewers: { create: reviewerIds.map((id) => ({ userId: id })) },
      },
      include: MR_INCLUDE,
    });
    await tx.documentBranch.update({ where: { id: branch.id }, data: { status: "SUBMITTED" } });

    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "mr.created",
      entityType: "merge_request",
      entityId: row.id,
      payload: { number: row.number, branchId: branch.id, title: row.title },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "mr.created",
      workspaceId,
      actorId: userId,
      targets,
      data: { mrId: row.id, number: row.number, chapterId: branch.chapterId },
    });
    return row;
  });

  return mapMergeRequest(created, ctx.settings.review.allowSelfApproval);
}

export async function listMergeRequests(
  workspaceId: string,
  userId: string,
  query: PaginationQuery & { status?: string; mine?: boolean; reviewRequested?: boolean },
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const { page, pageSize, skip, take } = getPagination(query);

  const where: Prisma.MergeRequestWhereInput = {
    workspaceId,
    ...(query.status ? { status: query.status as MergeRequestStatus } : {}),
    ...(query.mine ? { authorId: userId } : {}),
    ...(query.reviewRequested ? { reviewers: { some: { userId } } } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.mergeRequest.findMany({
      where,
      skip,
      take,
      orderBy: { number: "desc" },
      include: MR_INCLUDE,
    }),
    prisma.mergeRequest.count({ where }),
  ]);
  return paginatedResult(
    rows.map((row) => mapMergeRequest(row, ctx.settings.review.allowSelfApproval)),
    total,
    page,
    pageSize,
  );
}

/** Full review payload: diff, conflict state, and the viewer's permissions. */
export async function getMergeRequest(workspaceId: string, userId: string, mrId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const row = await requireMergeRequest(workspaceId, mrId);

  const branch = await prisma.documentBranch.findUnique({ where: { id: row.branchId } });
  if (!branch) throw notFound("Branch not found");

  const { plan, target, targetChanged } = await computeMergePlan(branch);
  const diff = diffDocuments(target.content, branch.content);
  const resolutions = await prisma.mergeConflict.findMany({ where: { mergeRequestId: mrId } });
  const resolutionMap = new Map(resolutions.map((item) => [item.blockKey, item]));

  const stats = approvalStats(row, ctx.settings.review.allowSelfApproval);
  const isAuthor = row.authorId === userId;
  const canReview = ctx.capabilities.has("mr.review") || ctx.capabilities.has("review.approve");
  const canMerge =
    ctx.capabilities.has("mr.merge") &&
    !TERMINAL.includes(row.status) &&
    (row.status === "APPROVED" || stats.approvals >= row.requiredApprovals);

  return {
    mergeRequest: mapMergeRequest(row, ctx.settings.review.allowSelfApproval),
    target: {
      kind: target.kind,
      id: target.id,
      title: target.title,
      updatedAt: target.updatedAt.toISOString(),
    },
    targetChanged: targetChanged(row.baseUpdatedAt),
    branchTitle: branch.title,
    diff: compactDiff(diff),
    titleChange:
      branch.title && branch.title !== target.title
        ? { before: target.title, after: branch.title }
        : null,
    conflicts: plan.conflicts.map((conflict) => {
      const resolution = resolutionMap.get(conflict.blockKey);
      return {
        blockKey: conflict.blockKey,
        baseText: conflict.baseText,
        oursText: conflict.oursText,
        theirsText: conflict.theirsText,
        oursNode: conflict.oursNode,
        theirsNode: conflict.theirsNode,
        resolution: resolution?.resolution ?? "UNRESOLVED",
        resolvedNode: resolution?.resolvedNode ?? null,
        resolvedAt: resolution?.resolvedAt?.toISOString() ?? null,
      };
    }),
    clean: plan.clean,
    viewer: {
      isAuthor,
      canReview: canReview && !TERMINAL.includes(row.status),
      canMerge,
      canResolve: (isAuthor || ctx.capabilities.has("mr.merge")) && !TERMINAL.includes(row.status),
      canClose:
        (isAuthor || ctx.capabilities.has("members.manage")) && !TERMINAL.includes(row.status),
      canReopen:
        (isAuthor || ctx.capabilities.has("members.manage")) &&
        (row.status === "CLOSED" || row.status === "REJECTED"),
      selfApprovalBlocked: isAuthor && !ctx.settings.review.allowSelfApproval,
    },
  };
}

function nextStatus(row: MrRow, allowSelfApproval: boolean): MergeRequestStatus {
  const stats = approvalStats(row, allowSelfApproval);
  if (stats.rejected > 0) return "REJECTED";
  if (stats.changesRequested > 0) return "CHANGES_REQUESTED";
  if (stats.approvals >= row.requiredApprovals) return "APPROVED";
  return "UNDER_REVIEW";
}

export async function reviewMergeRequest(
  workspaceId: string,
  userId: string,
  mrId: string,
  input: z.infer<typeof reviewMergeRequestSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  if (!ctx.capabilities.has("mr.review") && !ctx.capabilities.has("review.approve")) {
    throw forbidden("You do not have review authority in this workspace");
  }
  const row = await requireMergeRequest(workspaceId, mrId);
  if (TERMINAL.includes(row.status)) throw conflict("This Merge Request is closed");
  if (row.status === "DRAFT") throw conflict("This Merge Request is still a draft");
  if (row.authorId === userId && !ctx.settings.review.allowSelfApproval) {
    throw forbidden("You cannot review your own Merge Request in this workspace");
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.mergeRequestApproval.upsert({
      where: { mergeRequestId_reviewerId: { mergeRequestId: mrId, reviewerId: userId } },
      create: {
        mergeRequestId: mrId,
        reviewerId: userId,
        decision: input.decision as ReviewDecision,
        note: input.note ?? null,
      },
      update: { decision: input.decision as ReviewDecision, note: input.note ?? null },
    });
    await recordContribution(tx, {
      workspaceId,
      userId,
      kind: "REVIEW",
      mergeRequestId: mrId,
      note: input.decision,
      sourceKey: `mr-review:${mrId}:${userId}`,
    });
    const fresh = await tx.mergeRequest.findUnique({ where: { id: mrId }, include: MR_INCLUDE });
    if (!fresh) throw notFound("Merge Request not found");
    const status = nextStatus(fresh, ctx.settings.review.allowSelfApproval);
    const result = await tx.mergeRequest.update({
      where: { id: mrId },
      data: { status },
      include: MR_INCLUDE,
    });

    const event =
      input.decision === "APPROVED"
        ? "mr.approved"
        : input.decision === "CHANGES_REQUESTED"
          ? "mr.changes_requested"
          : "mr.rejected";

    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: event,
      entityType: "merge_request",
      entityId: mrId,
      payload: { number: row.number, decision: input.decision },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event,
      workspaceId,
      actorId: userId,
      targets: [row.authorId, ...row.reviewers.map((reviewer) => reviewer.userId)],
      data: { mrId, number: row.number, chapterId: row.branch.chapterId },
    });
    return result;
  });

  return mapMergeRequest(updated, ctx.settings.review.allowSelfApproval);
}

export async function updateMergeRequestStatus(
  workspaceId: string,
  userId: string,
  mrId: string,
  action: "OPEN" | "CLOSE" | "REOPEN",
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  const row = await requireMergeRequest(workspaceId, mrId);
  const isAuthor = row.authorId === userId;
  if (!isAuthor && !ctx.capabilities.has("members.manage")) {
    throw forbidden("Only the author or a manager can change this Merge Request");
  }

  if (action === "OPEN") {
    if (row.status !== "DRAFT") throw conflict("Only a draft can be opened");
  } else if (action === "CLOSE") {
    if (TERMINAL.includes(row.status)) throw conflict("This Merge Request is already closed");
  } else if (row.status !== "CLOSED" && row.status !== "REJECTED") {
    throw conflict("Only a closed or rejected Merge Request can be reopened");
  }

  const status: MergeRequestStatus = action === "CLOSE" ? "CLOSED" : "OPEN";
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.mergeRequest.update({
      where: { id: mrId },
      data: { status, closedAt: action === "CLOSE" ? new Date() : null },
      include: MR_INCLUDE,
    });
    if (action === "CLOSE") {
      await tx.documentBranch.update({ where: { id: row.branchId }, data: { status: "ACTIVE" } });
    }
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: action === "CLOSE" ? "mr.closed" : action === "REOPEN" ? "mr.reopened" : "mr.opened",
      entityType: "merge_request",
      entityId: mrId,
      payload: { number: row.number },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: action === "CLOSE" ? "mr.closed" : "mr.reopened",
      workspaceId,
      actorId: userId,
      targets: [row.authorId, ...row.reviewers.map((reviewer) => reviewer.userId)],
      data: { mrId, number: row.number },
    });
    return result;
  });

  return mapMergeRequest(updated, ctx.settings.review.allowSelfApproval);
}

export async function resolveMergeConflict(
  workspaceId: string,
  userId: string,
  mrId: string,
  input: z.infer<typeof resolveConflictSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  const row = await requireMergeRequest(workspaceId, mrId);
  if (row.authorId !== userId && !ctx.capabilities.has("mr.merge")) {
    throw forbidden("Only the author or a merge manager can resolve conflicts");
  }
  if (TERMINAL.includes(row.status)) throw conflict("This Merge Request is closed");

  const branch = await prisma.documentBranch.findUnique({ where: { id: row.branchId } });
  if (!branch) throw notFound("Branch not found");
  const { plan } = await computeMergePlan(branch);
  const conflictDescriptor = plan.conflicts.find((item) => item.blockKey === input.blockKey);
  if (!conflictDescriptor) throw notFound("This conflict no longer exists");

  const resolvedNode = input.resolution === "MANUAL" ? sanitizeSingleNode(input.node) : null;

  const saved = await prisma.$transaction(async (tx) => {
    const result = await tx.mergeConflict.upsert({
      where: { mergeRequestId_blockKey: { mergeRequestId: mrId, blockKey: input.blockKey } },
      create: {
        mergeRequestId: mrId,
        blockKey: input.blockKey,
        baseText: conflictDescriptor.baseText,
        oursText: conflictDescriptor.oursText,
        theirsText: conflictDescriptor.theirsText,
        resolution: input.resolution,
        resolvedNode: resolvedNode
          ? (resolvedNode as unknown as Prisma.InputJsonValue)
          : Prisma.DbNull,
        resolvedById: userId,
        resolvedAt: new Date(),
      },
      update: {
        baseText: conflictDescriptor.baseText,
        oursText: conflictDescriptor.oursText,
        theirsText: conflictDescriptor.theirsText,
        resolution: input.resolution,
        resolvedNode: resolvedNode
          ? (resolvedNode as unknown as Prisma.InputJsonValue)
          : Prisma.DbNull,
        resolvedById: userId,
        resolvedAt: new Date(),
      },
      select: { blockKey: true, resolution: true },
    });
    await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "mr.conflict_resolved",
      entityType: "merge_request",
      entityId: mrId,
      payload: { blockKey: input.blockKey, resolution: input.resolution },
    });
    return result;
  });

  return saved;
}

/**
 * Transactional merge. Validates approvals, re-computes the three-way plan
 * against the CURRENT main version, refuses to guess on unresolved conflicts,
 * writes an immutable revision, and NEVER publishes (PRD rule 15).
 */
export async function mergeMergeRequest(workspaceId: string, userId: string, mrId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "mr.merge");
  const row = await requireMergeRequest(workspaceId, mrId);
  if (TERMINAL.includes(row.status)) throw conflict("This Merge Request is already closed");
  if (row.status === "DRAFT") throw conflict("Open the Merge Request before merging");

  const stats = approvalStats(row, ctx.settings.review.allowSelfApproval);
  if (row.status !== "APPROVED" && stats.approvals < row.requiredApprovals) {
    throw forbidden(`This Merge Request needs ${row.requiredApprovals} approval(s) before merging`);
  }
  if (stats.changesRequested > 0 || stats.rejected > 0) {
    throw conflict("Outstanding review decisions must be cleared before merging");
  }

  const branch = await prisma.documentBranch.findUnique({ where: { id: row.branchId } });
  if (!branch) throw notFound("Branch not found");

  const { plan, target } = await computeMergePlan(branch);
  const resolutions = await prisma.mergeConflict.findMany({ where: { mergeRequestId: mrId } });
  const { content, unresolved } = resolvePlan(plan, resolutions);
  if (unresolved.length > 0) {
    throw conflict("Resolve every conflict before merging", { unresolved });
  }

  const processed = processDocument(content);
  const mergedTitle = branch.title?.trim() || target.title;

  const result = await prisma.$transaction(async (tx) => {
    let revisionVersion: number;

    if (target.kind === "CHAPTER") {
      await tx.chapter.update({
        where: { id: target.id },
        data: {
          title: mergedTitle,
          content: processed.content as unknown as Prisma.InputJsonValue,
          contentText: processed.contentText,
          wordCount: processed.wordCount,
        },
      });
      const aggregate = await tx.chapterRevision.aggregate({
        where: { chapterId: target.id },
        _max: { version: true },
      });
      revisionVersion = (aggregate._max.version ?? 0) + 1;
      await tx.chapterRevision.create({
        data: {
          workspaceId,
          chapterId: target.id,
          version: revisionVersion,
          content: processed.content as unknown as Prisma.InputJsonValue,
          contentText: processed.contentText,
          wordCount: processed.wordCount,
          note: `Merged MR #${row.number}`,
          mergeRequestId: mrId,
          createdById: userId,
        },
      });
      await tx.chapterCollaboration.upsert({
        where: { chapterId: target.id },
        create: {
          workspaceId,
          chapterId: target.id,
          workflowStatus: "APPROVED",
          createdById: userId,
        },
        update: { workflowStatus: "APPROVED" },
      });
    } else {
      await tx.article.update({
        where: { id: target.id },
        data: {
          title: mergedTitle,
          content: processed.content as unknown as Prisma.InputJsonValue,
          contentText: processed.contentText,
          wordCount: processed.wordCount,
          readingMinutes: readingTimeMinutes(processed.wordCount),
        },
      });
      const aggregate = await tx.articleRevision.aggregate({
        where: { articleId: target.id },
        _max: { version: true },
      });
      revisionVersion = (aggregate._max.version ?? 0) + 1;
      await tx.articleRevision.create({
        data: {
          workspaceId,
          articleId: target.id,
          version: revisionVersion,
          content: processed.content as unknown as Prisma.InputJsonValue,
          contentText: processed.contentText,
          wordCount: processed.wordCount,
          note: `Merged MR #${row.number}`,
          mergeRequestId: mrId,
          createdById: userId,
        },
      });
    }

    const updated = await tx.mergeRequest.update({
      where: { id: mrId },
      data: { status: "MERGED", mergedAt: new Date(), mergedById: userId },
      include: MR_INCLUDE,
    });
    await tx.documentBranch.update({ where: { id: branch.id }, data: { status: "MERGED" } });
    await recordContribution(tx, {
      workspaceId,
      userId: row.authorId,
      kind: "WRITING",
      chapterId: branch.chapterId ?? null,
      mergeRequestId: mrId,
      wordCount: processed.wordCount,
      sourceKey: `merge:${mrId}`,
    });
    await tx.mergeConflict.updateMany({
      where: { mergeRequestId: mrId, resolution: "UNRESOLVED" },
      data: { resolution: "MANUAL", resolvedById: userId, resolvedAt: new Date() },
    });

    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "mr.merged",
      entityType: "merge_request",
      entityId: mrId,
      payload: {
        number: row.number,
        revisionVersion,
        chapterId: branch.chapterId,
        articleId: branch.articleId,
      },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "mr.merged",
      workspaceId,
      actorId: userId,
      targets: [
        row.authorId,
        ...row.reviewers.map((reviewer) => reviewer.userId),
        ctx.workspace.ownerId,
      ],
      data: { mrId, number: row.number, chapterId: branch.chapterId, revisionVersion },
    });

    return { mergeRequest: updated, revisionVersion };
  });

  await syncBookWords(target.bookId);
  return {
    mergeRequest: mapMergeRequest(result.mergeRequest, ctx.settings.review.allowSelfApproval),
    revisionVersion: result.revisionVersion,
    published: false,
  };
}

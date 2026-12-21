import type { ApplicationStatus, Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { PaginationQuery } from "@/types/api.types";
import { getWorkspaceContext, MEMBER_USER_SELECT, requireCapability } from "./collaboration.core";
import { computeDecisionStats, latestProposalVersion } from "./application-review.service";

const INBOX_INCLUDE = {
  applicant: { select: MEMBER_USER_SELECT },
  role: { select: { id: true, title: true, grantedRole: true } },
  opportunity: { select: { id: true, title: true } },
  proposals: {
    orderBy: { version: "desc" as const },
    take: 1,
    select: { id: true, version: true, title: true, wordCount: true, createdAt: true },
  },
  _count: { select: { proposals: true, attachments: true } },
} satisfies Prisma.CollaborationApplicationInclude;

type InboxRow = Prisma.CollaborationApplicationGetPayload<{ include: typeof INBOX_INCLUDE }>;

function mapInbox(row: InboxRow) {
  return {
    id: row.id,
    status: row.status,
    applicant: row.applicant,
    role: row.role,
    opportunity: row.opportunity,
    message: row.message,
    proposedContribution: row.proposedContribution,
    proposedChapterTitle: row.proposedChapterTitle,
    latestProposal: row.proposals[0]
      ? {
          id: row.proposals[0].id,
          version: row.proposals[0].version,
          title: row.proposals[0].title,
          wordCount: row.proposals[0].wordCount,
          createdAt: row.proposals[0].createdAt.toISOString(),
        }
      : null,
    counts: { proposals: row._count.proposals, attachments: row._count.attachments },
    submittedAt: row.submittedAt?.toISOString() ?? null,
    lastActivityAt: row.lastActivityAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listWorkspaceApplications(
  workspaceId: string,
  userId: string,
  query: PaginationQuery & { status?: string; roleId?: string },
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "application.review");
  const { page, pageSize, skip, take } = getPagination(query);

  const where: Prisma.CollaborationApplicationWhereInput = {
    workspaceId,
    status: query.status ? (query.status as ApplicationStatus) : { not: "DRAFT" },
    ...(query.roleId ? { roleId: query.roleId } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.collaborationApplication.findMany({
      where,
      skip,
      take,
      orderBy: { lastActivityAt: "desc" },
      include: INBOX_INCLUDE,
    }),
    prisma.collaborationApplication.count({ where }),
  ]);

  const counts = await prisma.collaborationApplication.groupBy({
    by: ["status"],
    where: { workspaceId, status: { not: "DRAFT" } },
    _count: { _all: true },
  });

  return {
    ...paginatedResult(rows.map(mapInbox), total, page, pageSize),
    counts: Object.fromEntries(counts.map((row) => [row.status, row._count._all])),
  };
}

/**
 * Full review payload. Internal notes and reviewer decisions are included
 * ONLY here — the applicant-facing endpoint never reads them.
 */
export async function getWorkspaceApplication(
  workspaceId: string,
  userId: string,
  applicationId: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "application.review");

  const row = await prisma.collaborationApplication.findFirst({
    where: { id: applicationId, workspaceId },
    include: {
      applicant: { select: { ...MEMBER_USER_SELECT, bio: true, createdAt: true } },
      role: {
        select: {
          id: true,
          title: true,
          grantedRole: true,
          chapterId: true,
          slots: true,
          filledCount: true,
          isOpen: true,
          chapter: { select: { id: true, title: true } },
        },
      },
      opportunity: { select: { id: true, title: true, maxContributors: true, status: true } },
      proposals: {
        orderBy: { version: "desc" },
        select: {
          id: true,
          version: true,
          title: true,
          content: true,
          contentText: true,
          wordCount: true,
          outline: true,
          note: true,
          createdAt: true,
        },
      },
      attachments: {
        include: { asset: { select: { id: true, url: true, mimeType: true, sizeBytes: true } } },
      },
      events: {
        orderBy: { createdAt: "asc" },
        include: { actor: { select: MEMBER_USER_SELECT } },
      },
      reviewerAssignments: {
        include: {
          user: { select: MEMBER_USER_SELECT },
          assignedBy: { select: MEMBER_USER_SELECT },
        },
      },
      notes: {
        where: { deletedAt: null },
        orderBy: { createdAt: "asc" },
        include: { author: { select: MEMBER_USER_SELECT } },
      },
    },
  });
  if (!row) throw notFound("Application not found");

  const version = await latestProposalVersion(applicationId);
  const reviews = await prisma.applicationReview.findMany({
    where: { applicationId, proposalVersion: version },
    orderBy: { updatedAt: "desc" },
    include: { reviewer: { select: MEMBER_USER_SELECT } },
  });
  const stats = computeDecisionStats(
    reviews,
    ctx.workspace.ownerId,
    ctx.settings.applicationReview,
  );

  const [publicArticles, publicBooks, activeMembers, pastReviews] = await Promise.all([
    prisma.article.count({ where: { authorId: row.applicantId, status: "PUBLISHED" } }),
    prisma.book.count({ where: { authorId: row.applicantId, status: "PUBLISHED" } }),
    prisma.workspaceMember.count({ where: { workspaceId, status: "ACTIVE" } }),
    prisma.applicationReview.findMany({
      where: { applicationId, proposalVersion: { lt: version } },
      orderBy: [{ proposalVersion: "desc" }, { updatedAt: "desc" }],
      include: { reviewer: { select: MEMBER_USER_SELECT } },
      take: 50,
    }),
  ]);

  const isTerminal = ["ACCEPTED", "REJECTED", "WITHDRAWN", "EXPIRED"].includes(row.status);
  const canReview = !isTerminal && row.status !== "DRAFT" && row.applicantId !== userId;
  const canAccept = canReview && ctx.capabilities.has("members.manage") && stats.satisfied;

  return {
    id: row.id,
    status: row.status,
    message: row.message,
    proposedContribution: row.proposedContribution,
    experience: row.experience,
    proposedChapterTitle: row.proposedChapterTitle,
    references: Array.isArray(row.references) ? row.references : [],
    applicant: row.applicant,
    applicantPortfolio: { articles: publicArticles, books: publicBooks },
    role: row.role,
    opportunity: row.opportunity,
    capacity: {
      maxContributors: row.opportunity.maxContributors,
      activeMembers,
      roleSlots: row.role?.slots ?? null,
      roleFilled: row.role?.filledCount ?? null,
    },
    proposals: row.proposals.map((proposal) => ({
      id: proposal.id,
      version: proposal.version,
      title: proposal.title,
      content: proposal.content,
      contentText: proposal.contentText,
      wordCount: proposal.wordCount,
      outline: proposal.outline,
      note: proposal.note,
      createdAt: proposal.createdAt.toISOString(),
    })),
    attachments: row.attachments.map((attachment) => ({
      id: attachment.id,
      label: attachment.label,
      url: attachment.asset.url,
      mimeType: attachment.asset.mimeType,
      sizeBytes: attachment.asset.sizeBytes,
    })),
    timeline: row.events.map((event) => ({
      id: event.id,
      type: event.type,
      actor: event.actor,
      payload: event.payload,
      createdAt: event.createdAt.toISOString(),
    })),
    latestVersion: version,
    reviews: reviews.map((review) => ({
      id: review.id,
      reviewer: review.reviewer,
      decision: review.decision,
      note: review.note,
      proposalVersion: review.proposalVersion,
      createdAt: review.createdAt.toISOString(),
      updatedAt: review.updatedAt.toISOString(),
    })),
    pastReviews: pastReviews.map((review) => ({
      id: review.id,
      reviewer: review.reviewer,
      decision: review.decision,
      note: review.note,
      proposalVersion: review.proposalVersion,
      createdAt: review.createdAt.toISOString(),
      updatedAt: review.updatedAt.toISOString(),
    })),
    notes: row.notes.map((note) => ({
      id: note.id,
      author: note.author,
      body: note.body,
      createdAt: note.createdAt.toISOString(),
    })),
    reviewers: row.reviewerAssignments.map((assignment) => ({
      id: assignment.id,
      user: assignment.user,
      assignedBy: assignment.assignedBy,
      createdAt: assignment.createdAt.toISOString(),
    })),
    stats,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
    resultingMemberId: row.resultingMemberId,
    chapterAssignmentId: row.chapterAssignmentId,
    viewer: {
      isApplicant: row.applicantId === userId,
      canReview,
      canAccept,
      canManageReviewers: ctx.capabilities.has("application.review") && !isTerminal,
      canWriteNotes: ctx.capabilities.has("application.review"),
      isOwner: ctx.isOwner,
    },
  };
}

import type { ApplicationStatus, Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { PaginationQuery } from "@/types/api.types";
import { getWorkspaceContext, MEMBER_USER_SELECT, requireCapability } from "./collaboration.core";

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

/** Read-only queue for owners and authorized reviewers. Decisions land in F3. */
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
      role: { select: { id: true, title: true, grantedRole: true, chapterId: true } },
      opportunity: { select: { id: true, title: true } },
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
    },
  });
  if (!row) throw notFound("Application not found");

  const publicWorks = await prisma.article.count({
    where: { authorId: row.applicantId, status: "PUBLISHED" },
  });
  const publicBooks = await prisma.book.count({
    where: { authorId: row.applicantId, status: "PUBLISHED" },
  });

  return {
    id: row.id,
    status: row.status,
    message: row.message,
    proposedContribution: row.proposedContribution,
    experience: row.experience,
    proposedChapterTitle: row.proposedChapterTitle,
    references: Array.isArray(row.references) ? row.references : [],
    applicant: row.applicant,
    applicantPortfolio: { articles: publicWorks, books: publicBooks },
    role: row.role,
    opportunity: row.opportunity,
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
    submittedAt: row.submittedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
    /** F3 wires the decision actions; F2 is inspection only. */
    canDecide: false,
  };
}

import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { PaginationQuery } from "@/types/api.types";
import { MEMBER_USER_SELECT } from "./collaboration.core";
import { workspaceSettingsSchema } from "./collaboration.schemas";

const MR_TERMINAL = ["MERGED", "CLOSED", "REJECTED"] as const;
const WITHDRAWAL_OPEN = ["PENDING", "UNDER_REVIEW", "APPROVED"] as const;

/**
 * Platform-wide collaboration oversight. Read-only by design: workspace
 * governance (approvals, withdrawals, merging) stays with workspace managers.
 * Access is gated by platform permissions at the route layer.
 */
export async function getCollaborationAdminStats() {
  const now = new Date();
  const [
    workspaces,
    archivedWorkspaces,
    activeMembers,
    openMergeRequests,
    mergedMergeRequests,
    unresolvedConflicts,
    pendingWithdrawals,
    pendingInvitations,
    pendingJoinRequests,
    activeBranches,
    failedDistributions,
    revenueByCurrency,
  ] = await Promise.all([
    prisma.collaborationWorkspace.count({ where: { archivedAt: null } }),
    prisma.collaborationWorkspace.count({ where: { archivedAt: { not: null } } }),
    prisma.workspaceMember.count({ where: { status: "ACTIVE" } }),
    prisma.mergeRequest.count({ where: { status: { notIn: [...MR_TERMINAL] } } }),
    prisma.mergeRequest.count({ where: { status: "MERGED" } }),
    prisma.mergeConflict.count({ where: { resolution: "UNRESOLVED" } }),
    prisma.withdrawalRequest.count({ where: { status: { in: [...WITHDRAWAL_OPEN] } } }),
    prisma.workspaceInvitation.count({ where: { status: "PENDING", expiresAt: { gt: now } } }),
    prisma.workspaceJoinRequest.count({ where: { status: "PENDING" } }),
    prisma.documentBranch.count({ where: { status: { in: ["ACTIVE", "SUBMITTED"] } } }),
    prisma.revenueShareDistribution.count({ where: { status: "FAILED" } }),
    prisma.revenueShareDistribution.groupBy({
      by: ["currencyCode"],
      where: { status: "DISTRIBUTED" },
      _sum: { sharedCents: true },
      _count: { _all: true },
    }),
  ]);

  return {
    workspaces,
    archivedWorkspaces,
    activeMembers,
    openMergeRequests,
    mergedMergeRequests,
    unresolvedConflicts,
    pendingWithdrawals,
    pendingInvitations,
    pendingJoinRequests,
    activeBranches,
    failedDistributions,
    revenue: revenueByCurrency.map((row) => ({
      currencyCode: row.currencyCode,
      sharedCents: row._sum.sharedCents ?? 0,
      distributions: row._count._all,
    })),
  };
}

const WORKSPACE_INCLUDE = {
  owner: { select: MEMBER_USER_SELECT },
  book: { select: { id: true, title: true, slug: true, status: true, coverImageUrl: true } },
  article: { select: { id: true, title: true, slug: true, status: true, coverImageUrl: true } },
  _count: {
    select: {
      members: { where: { status: "ACTIVE" } },
      mergeRequests: true,
      withdrawalRequests: true,
    },
  },
} satisfies Prisma.CollaborationWorkspaceInclude;

type WorkspaceRow = Prisma.CollaborationWorkspaceGetPayload<{ include: typeof WORKSPACE_INCLUDE }>;

function mapWorkspace(row: WorkspaceRow) {
  return {
    id: row.id,
    targetType: row.targetType,
    owner: row.owner,
    content: row.book ?? row.article,
    memberCount: row._count.members,
    mergeRequestCount: row._count.mergeRequests,
    withdrawalCount: row._count.withdrawalRequests,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listAdminWorkspaces(
  query: PaginationQuery & { q?: string; targetType?: "BOOK" | "ARTICLE"; archived?: boolean },
) {
  const { page, pageSize, skip, take } = getPagination(query);

  const where: Prisma.CollaborationWorkspaceWhereInput = {
    archivedAt: query.archived ? { not: null } : null,
    ...(query.targetType ? { targetType: query.targetType } : {}),
    ...(query.q
      ? {
          OR: [
            { book: { title: { contains: query.q, mode: "insensitive" } } },
            { article: { title: { contains: query.q, mode: "insensitive" } } },
            { owner: { username: { contains: query.q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.collaborationWorkspace.findMany({
      where,
      skip,
      take,
      orderBy: { updatedAt: "desc" },
      include: WORKSPACE_INCLUDE,
    }),
    prisma.collaborationWorkspace.count({ where }),
  ]);
  return paginatedResult(rows.map(mapWorkspace), total, page, pageSize);
}

/** Read-only workspace inspection for platform admins (no membership needed). */
export async function getAdminWorkspaceDetail(workspaceId: string) {
  const workspace = await prisma.collaborationWorkspace.findUnique({
    where: { id: workspaceId },
    include: WORKSPACE_INCLUDE,
  });
  if (!workspace) throw notFound("Workspace not found");

  const [members, mergeRequests, withdrawals, activity, rules] = await Promise.all([
    prisma.workspaceMember.findMany({
      where: { workspaceId, status: "ACTIVE" },
      orderBy: { joinedAt: "asc" },
      include: { user: { select: MEMBER_USER_SELECT }, customRole: { select: { name: true } } },
    }),
    prisma.mergeRequest.findMany({
      where: { workspaceId },
      orderBy: { number: "desc" },
      take: 20,
      select: {
        id: true,
        number: true,
        title: true,
        status: true,
        requiredApprovals: true,
        createdAt: true,
        mergedAt: true,
        author: { select: MEMBER_USER_SELECT },
        _count: { select: { approvals: true, conflicts: true } },
      },
    }),
    prisma.withdrawalRequest.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        type: true,
        status: true,
        targetSummary: true,
        createdAt: true,
        requester: { select: MEMBER_USER_SELECT },
      },
    }),
    prisma.workspaceActivity.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: 25,
      include: { actor: { select: MEMBER_USER_SELECT } },
    }),
    prisma.revenueShareRule.findMany({
      where: { workspaceId },
      include: { user: { select: MEMBER_USER_SELECT } },
    }),
  ]);

  return {
    workspace: mapWorkspace(workspace),
    settings: workspaceSettingsSchema.parse(workspace.settings ?? {}),
    publicationApprovedAt: workspace.publicationApprovedAt?.toISOString() ?? null,
    members: members.map((member) => ({
      id: member.id,
      user: member.user,
      builtinRole: member.builtinRole,
      customRole: member.customRole,
      joinedAt: member.joinedAt.toISOString(),
    })),
    mergeRequests: mergeRequests.map((request) => ({
      id: request.id,
      number: request.number,
      title: request.title,
      status: request.status,
      requiredApprovals: request.requiredApprovals,
      approvals: request._count.approvals,
      conflicts: request._count.conflicts,
      author: request.author,
      createdAt: request.createdAt.toISOString(),
      mergedAt: request.mergedAt?.toISOString() ?? null,
    })),
    withdrawals: withdrawals.map((request) => ({
      id: request.id,
      type: request.type,
      status: request.status,
      targetSummary: request.targetSummary,
      requester: request.requester,
      createdAt: request.createdAt.toISOString(),
    })),
    revenueRules: rules.map((rule) => ({
      id: rule.id,
      user: rule.user,
      shareBps: rule.shareBps,
      isActive: rule.isActive,
    })),
    activity: activity.map((entry) => ({
      id: entry.id,
      type: entry.type,
      actor: entry.actor,
      createdAt: entry.createdAt.toISOString(),
    })),
  };
}

/** Cross-workspace withdrawal queue for platform oversight. */
export async function listAdminWithdrawals(query: PaginationQuery & { status?: string }) {
  const { page, pageSize, skip, take } = getPagination(query);
  const where: Prisma.WithdrawalRequestWhereInput = query.status
    ? { status: query.status as never }
    : { status: { in: [...WITHDRAWAL_OPEN] } };

  const [rows, total] = await Promise.all([
    prisma.withdrawalRequest.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: {
        requester: { select: MEMBER_USER_SELECT },
        chapter: { select: { id: true, title: true, status: true } },
        workspace: {
          select: {
            id: true,
            targetType: true,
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
      id: row.id,
      workspaceId: row.workspaceId,
      projectTitle: row.workspace.book?.title ?? row.workspace.article?.title ?? null,
      type: row.type,
      status: row.status,
      reason: row.reason,
      targetSummary: row.targetSummary,
      mergedAtRequest: row.mergedAtRequest,
      requester: row.requester,
      chapter: row.chapter,
      createdAt: row.createdAt.toISOString(),
      completedAt: row.completedAt?.toISOString() ?? null,
    })),
    total,
    page,
    pageSize,
  );
}

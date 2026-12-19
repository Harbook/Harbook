import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { PaginationQuery } from "@/types/api.types";
import { MEMBER_USER_SELECT } from "./collaboration.core";
import { workspaceSettingsSchema } from "./collaboration.schemas";
import type { OpportunityInteractionValue } from "@/config/collaboration";

/** Candidate ceiling: relevance ranking runs in memory over a bounded set. */
const MAX_CANDIDATES = 200;
const DISMISS_KINDS = ["DISMISSED", "NOT_INTERESTED"] as const;

const OPPORTUNITY_INCLUDE = {
  roles: {
    where: { isOpen: true },
    orderBy: { sortOrder: "asc" as const },
    include: { chapter: { select: { id: true, title: true, orderIndex: true } } },
  },
  workspace: {
    select: {
      id: true,
      targetType: true,
      ownerId: true,
      bookId: true,
      articleId: true,
      settings: true,
      owner: { select: MEMBER_USER_SELECT },
      book: {
        select: {
          id: true,
          title: true,
          slug: true,
          coverImageUrl: true,
          categoryId: true,
          category: { select: { id: true, slug: true, name: true } },
        },
      },
      article: {
        select: {
          id: true,
          title: true,
          slug: true,
          coverImageUrl: true,
          categoryId: true,
          category: { select: { id: true, slug: true, name: true } },
        },
      },
      members: {
        where: { status: "ACTIVE" as const },
        take: 8,
        select: { builtinRole: true, user: { select: MEMBER_USER_SELECT } },
      },
      _count: { select: { members: { where: { status: "ACTIVE" as const } } } },
    },
  },
} satisfies Prisma.CollaborationOpportunityInclude;

type OpportunityRow = Prisma.CollaborationOpportunityGetPayload<{
  include: typeof OPPORTUNITY_INCLUDE;
}>;

function openSlots(row: OpportunityRow): number {
  return row.roles.reduce((sum, role) => sum + Math.max(0, role.slots - role.filledCount), 0);
}

function hasCapacity(row: OpportunityRow): boolean {
  const cap = row.maxContributors;
  if (cap !== null && row.workspace._count.members >= cap) return false;
  return openSlots(row) > 0;
}

function mapCard(row: OpportunityRow, score: number) {
  const content = row.workspace.book ?? row.workspace.article;
  return {
    id: row.id,
    workspaceId: row.workspace.id,
    title: row.title,
    summary: row.summary,
    skills: row.skills,
    deadline: row.deadline?.toISOString() ?? null,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    targetType: row.workspace.targetType,
    project: content
      ? {
          id: content.id,
          title: content.title,
          slug: content.slug,
          coverImageUrl: content.coverImageUrl,
        }
      : null,
    category: content?.category ?? null,
    owner: row.workspace.owner,
    contributors: row.workspace.members.map((member) => member.user),
    memberCount: row.workspace._count.members,
    openSlots: openSlots(row),
    roles: row.roles.map((role) => ({
      id: role.id,
      title: role.title,
      grantedRole: role.grantedRole,
      chapter: role.chapter,
      skills: role.skills,
      slotsLeft: Math.max(0, role.slots - role.filledCount),
    })),
    score,
  };
}

interface ViewerSignals {
  followed: Set<string>;
  memberWorkspaceIds: Set<string>;
  roles: Set<string>;
  categoryIds: Set<string>;
  dismissed: Set<string>;
}

async function loadSignals(viewerId: string | null): Promise<ViewerSignals> {
  if (!viewerId) {
    return {
      followed: new Set(),
      memberWorkspaceIds: new Set(),
      roles: new Set(),
      categoryIds: new Set(),
      dismissed: new Set(),
    };
  }
  const [follows, memberships, books, articles, interactions] = await Promise.all([
    prisma.follow.findMany({ where: { followerId: viewerId }, select: { followingId: true } }),
    prisma.workspaceMember.findMany({
      where: { userId: viewerId, status: "ACTIVE" },
      select: { workspaceId: true, builtinRole: true },
    }),
    prisma.book.findMany({
      where: { authorId: viewerId, categoryId: { not: null } },
      select: { categoryId: true },
      take: 50,
    }),
    prisma.article.findMany({
      where: { authorId: viewerId, categoryId: { not: null } },
      select: { categoryId: true },
      take: 50,
    }),
    prisma.opportunityInteraction.findMany({
      where: { userId: viewerId, kind: { in: [...DISMISS_KINDS] } },
      select: { opportunityId: true },
    }),
  ]);

  return {
    followed: new Set(follows.map((row) => row.followingId)),
    memberWorkspaceIds: new Set(memberships.map((row) => row.workspaceId)),
    roles: new Set(memberships.map((row) => row.builtinRole)),
    categoryIds: new Set(
      [...books, ...articles]
        .map((row) => row.categoryId)
        .filter((id): id is string => Boolean(id)),
    ),
    dismissed: new Set(interactions.map((row) => row.opportunityId)),
  };
}

/** Relevance-first scoring (PRD §8/§10). Popularity is deliberately absent. */
function scoreOpportunity(row: OpportunityRow, signals: ViewerSignals, now: number): number {
  let score = 0;
  if (signals.followed.has(row.workspace.ownerId)) score += 40;
  if (row.roles.some((role) => signals.roles.has(role.grantedRole))) score += 25;

  const content = row.workspace.book ?? row.workspace.article;
  if (content?.categoryId && signals.categoryIds.has(content.categoryId)) score += 15;

  const skillOverlap = row.skills.filter((skill) =>
    row.roles.some((role) => role.skills.includes(skill)),
  ).length;
  score += Math.min(30, skillOverlap * 10);

  const published = row.publishedAt?.getTime() ?? row.createdAt.getTime();
  const days = Math.max(0, (now - published) / 86_400_000);
  score += Math.max(0, 15 - Math.floor(days / 2));

  if (openSlots(row) > 1) score += 5;
  return score;
}

export async function listPublicOpportunities(
  viewerId: string | null,
  query: PaginationQuery & { q?: string; role?: string; context?: "feed" | "browse" },
) {
  const { page, pageSize } = getPagination(query);
  const now = Date.now();
  const signals = await loadSignals(viewerId);

  const candidates = await prisma.collaborationOpportunity.findMany({
    where: {
      status: "OPEN",
      isPublic: true,
      acceptingApplications: true,
      workspace: { archivedAt: null },
      roles: { some: { isOpen: true } },
      OR: [{ deadline: null }, { deadline: { gt: new Date(now) } }],
      ...(signals.memberWorkspaceIds.size
        ? { workspaceId: { notIn: [...signals.memberWorkspaceIds] } }
        : {}),
      ...(signals.dismissed.size ? { id: { notIn: [...signals.dismissed] } } : {}),
      ...(query.role
        ? { roles: { some: { isOpen: true, grantedRole: query.role as never } } }
        : {}),
      ...(query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: "insensitive" } },
              { summary: { contains: query.q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    take: MAX_CANDIDATES,
    orderBy: { publishedAt: "desc" },
    include: OPPORTUNITY_INCLUDE,
  });

  const ranked = candidates
    .filter(hasCapacity)
    .map((row) => ({ row, score: scoreOpportunity(row, signals, now) }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.row.publishedAt?.getTime() ?? 0) - (a.row.publishedAt?.getTime() ?? 0),
    );

  // Feed modules stay small so they never dominate the timeline.
  const limit = query.context === "feed" ? Math.min(pageSize, 6) : pageSize;
  const start = (page - 1) * limit;
  const slice = ranked.slice(start, start + limit);

  return paginatedResult(
    slice.map((entry) => mapCard(entry.row, entry.score)),
    ranked.length,
    page,
    limit,
  );
}

export async function getPublicOpportunity(opportunityId: string, viewerId: string | null) {
  const row = await prisma.collaborationOpportunity.findUnique({
    where: { id: opportunityId },
    include: OPPORTUNITY_INCLUDE,
  });
  if (!row) throw notFound("Opportunity not found");

  const membership = viewerId
    ? await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: row.workspace.id, userId: viewerId } },
        select: { status: true },
      })
    : null;
  const isMember = membership?.status === "ACTIVE";
  const isOwner = viewerId === row.workspace.ownerId;
  const publiclyVisible = row.status === "OPEN" && row.isPublic;
  if (!publiclyVisible && !isMember && !isOwner) throw notFound("Opportunity not found");

  const settings = workspaceSettingsSchema.parse(row.workspace.settings ?? {});
  const pending = viewerId
    ? await prisma.workspaceJoinRequest.findFirst({
        where: { workspaceId: row.workspace.id, userId: viewerId, status: "PENDING" },
        select: { id: true },
      })
    : null;

  const content = row.workspace.book ?? row.workspace.article;
  return {
    ...mapCard(row, 0),
    description: row.description,
    instructions: row.instructions,
    status: row.status,
    acceptingApplications: row.acceptingApplications,
    maxContributors: row.maxContributors,
    roles: row.roles.map((role) => ({
      id: role.id,
      title: role.title,
      description: role.description,
      grantedRole: role.grantedRole,
      expectedContribution: role.expectedContribution,
      chapter: role.chapter,
      skills: role.skills,
      slots: role.slots,
      slotsLeft: Math.max(0, role.slots - role.filledCount),
    })),
    viewer: {
      isOwner,
      isMember,
      hasPendingRequest: pending !== null,
      canRequest:
        Boolean(viewerId) &&
        !isMember &&
        !isOwner &&
        row.acceptingApplications &&
        row.status === "OPEN" &&
        settings.membership.allowJoinRequests &&
        hasCapacity(row),
    },
    project: content
      ? {
          id: content.id,
          title: content.title,
          slug: content.slug,
          coverImageUrl: content.coverImageUrl,
        }
      : null,
  };
}

export async function recordOpportunityInteraction(
  userId: string,
  opportunityId: string,
  kind: OpportunityInteractionValue,
) {
  const row = await prisma.collaborationOpportunity.findUnique({
    where: { id: opportunityId },
    select: { id: true, isPublic: true, status: true },
  });
  if (!row || !row.isPublic || row.status !== "OPEN") throw notFound("Opportunity not found");

  await prisma.opportunityInteraction.upsert({
    where: { userId_opportunityId_kind: { userId, opportunityId, kind } },
    create: { userId, opportunityId, kind },
    update: {},
  });
  return { opportunityId, kind };
}

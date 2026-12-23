import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { PaginationQuery } from "@/types/api.types";
import { FEED_FREQUENCY_RULES, SHOW_LESS_SUPPRESSION_DAYS } from "@/config/collaboration";
import type { OpportunityInteractionValue } from "@/config/collaboration";
import { MEMBER_USER_SELECT } from "./collaboration.core";
import { workspaceSettingsSchema } from "./collaboration.schemas";
import { getCollaborationPreferences } from "./collaboration-discovery.service";

/** Candidate ceiling: relevance ranking runs in memory over a bounded set. */
const MAX_CANDIDATES = 200;
const HIDE_KINDS: OpportunityInteractionValue[] = ["DISMISSED", "NOT_INTERESTED", "HIDE_PROJECT"];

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
      archivedAt: true,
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

/** Card shape is unchanged from F1 so existing UI/hooks keep working. */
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
  previousRoles: Set<string>;
  authoredCategoryIds: Set<string>;
  hiddenOpportunityIds: Set<string>;
  suppressedOwnerIds: Set<string>;
  suppressedCategoryIds: Set<string>;
  preferredRoles: Set<string>;
  preferredCategoryIds: Set<string>;
  skills: Set<string>;
  projectTypes: Set<string>;
  discoveryEnabled: boolean;
  feedMax: number;
}

async function loadSignals(viewerId: string | null): Promise<ViewerSignals> {
  const empty: ViewerSignals = {
    followed: new Set(),
    memberWorkspaceIds: new Set(),
    previousRoles: new Set(),
    authoredCategoryIds: new Set(),
    hiddenOpportunityIds: new Set(),
    suppressedOwnerIds: new Set(),
    suppressedCategoryIds: new Set(),
    preferredRoles: new Set(),
    preferredCategoryIds: new Set(),
    skills: new Set(),
    projectTypes: new Set(),
    discoveryEnabled: true,
    feedMax: FEED_FREQUENCY_RULES.NORMAL.max,
  };
  if (!viewerId) return empty;

  const cutoff = new Date(Date.now() - SHOW_LESS_SUPPRESSION_DAYS * 86_400_000);
  const [follows, memberships, books, articles, interactions, preferences] = await Promise.all([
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
      where: { userId: viewerId, kind: { in: [...HIDE_KINDS, "SHOW_LESS"] } },
      select: { opportunityId: true, kind: true, ownerId: true, categoryId: true, createdAt: true },
    }),
    getCollaborationPreferences(viewerId),
  ]);

  const hidden = new Set<string>();
  const owners = new Set<string>();
  const categories = new Set<string>();
  for (const row of interactions) {
    if (HIDE_KINDS.includes(row.kind as OpportunityInteractionValue)) {
      hidden.add(row.opportunityId);
      continue;
    }
    if (row.kind === "SHOW_LESS" && row.createdAt.getTime() >= cutoff.getTime()) {
      if (row.ownerId) owners.add(row.ownerId);
      if (row.categoryId) categories.add(row.categoryId);
    }
  }

  return {
    followed: new Set(follows.map((row) => row.followingId)),
    memberWorkspaceIds: new Set(memberships.map((row) => row.workspaceId)),
    previousRoles: new Set(memberships.map((row) => row.builtinRole)),
    authoredCategoryIds: new Set(
      [...books, ...articles]
        .map((row) => row.categoryId)
        .filter((id): id is string => Boolean(id)),
    ),
    hiddenOpportunityIds: hidden,
    suppressedOwnerIds: owners,
    suppressedCategoryIds: categories,
    preferredRoles: new Set(preferences.preferredRoles),
    preferredCategoryIds: new Set(preferences.preferredCategoryIds),
    skills: new Set(preferences.skills),
    projectTypes: new Set(preferences.projectTypes),
    discoveryEnabled: preferences.isEnabled,
    feedMax: FEED_FREQUENCY_RULES[preferences.feedFrequency].max,
  };
}

/**
 * Relevance-first scoring (PRD §8/§10).
 * Explicit preferences outweigh behavioural signals; popularity is absent.
 */
function scoreOpportunity(row: OpportunityRow, signals: ViewerSignals, now: number): number {
  let score = 0;
  const content = row.workspace.book ?? row.workspace.article;
  const roleSkills = new Set(row.roles.flatMap((role) => role.skills));
  const allSkills = new Set([...row.skills, ...roleSkills]);

  // Explicit intent — strongest signals.
  if (row.roles.some((role) => signals.preferredRoles.has(role.grantedRole))) score += 35;
  if (content?.categoryId && signals.preferredCategoryIds.has(content.categoryId)) score += 30;
  const skillHits = [...allSkills].filter((skill) => signals.skills.has(skill)).length;
  score += Math.min(36, skillHits * 12);
  if (signals.projectTypes.has(row.workspace.targetType)) score += 10;

  // Social graph.
  if (signals.followed.has(row.workspace.ownerId)) score += 20;

  // Behavioural — deliberately weaker.
  if (row.roles.some((role) => signals.previousRoles.has(role.grantedRole))) score += 15;
  if (content?.categoryId && signals.authoredCategoryIds.has(content.categoryId)) score += 8;

  // Freshness + availability.
  const published = row.publishedAt?.getTime() ?? row.createdAt.getTime();
  const days = Math.max(0, (now - published) / 86_400_000);
  score += Math.max(0, 15 - Math.floor(days / 2));
  if (openSlots(row) > 1) score += 5;

  return score;
}

function isSuppressed(row: OpportunityRow, signals: ViewerSignals): boolean {
  if (signals.hiddenOpportunityIds.has(row.id)) return true;
  if (signals.memberWorkspaceIds.has(row.workspace.id)) return true;
  if (signals.suppressedOwnerIds.has(row.workspace.ownerId)) return true;
  const content = row.workspace.book ?? row.workspace.article;
  if (content?.categoryId && signals.suppressedCategoryIds.has(content.categoryId)) return true;
  return false;
}

export async function listPublicOpportunities(
  viewerId: string | null,
  query: PaginationQuery & { q?: string; role?: string; context?: "feed" | "browse" },
) {
  const { page, pageSize } = getPagination(query);
  const now = Date.now();
  const signals = await loadSignals(viewerId);
  const isFeed = query.context === "feed";

  // Feed respect for the user's opt-out / frequency. Browsing stays available.
  if (isFeed && (!signals.discoveryEnabled || signals.feedMax === 0)) {
    return paginatedResult([], 0, page, pageSize);
  }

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
      ...(signals.hiddenOpportunityIds.size
        ? { id: { notIn: [...signals.hiddenOpportunityIds] } }
        : {}),
      ...(query.role
        ? { roles: { some: { isOpen: true, grantedRole: query.role as never } } }
        : {}),
      ...(query.q
        ? {
            AND: [
              {
                OR: [
                  { title: { contains: query.q, mode: "insensitive" } },
                  { summary: { contains: query.q, mode: "insensitive" } },
                ],
              },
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
    .filter((row) => !isSuppressed(row, signals))
    .map((row) => ({ row, score: scoreOpportunity(row, signals, now) }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.row.publishedAt?.getTime() ?? 0) - (a.row.publishedAt?.getTime() ?? 0),
    );

  const limit = isFeed ? Math.min(pageSize, signals.feedMax) : pageSize;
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
  const publiclyVisible = row.status === "OPEN" && row.isPublic && !row.workspace.archivedAt;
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

/**
 * Records a recommendation interaction. SHOW_LESS captures the owner and
 * category at write time so suppression needs no extra joins on read.
 */
export async function recordOpportunityInteraction(
  userId: string,
  opportunityId: string,
  kind: OpportunityInteractionValue,
) {
  const row = await prisma.collaborationOpportunity.findUnique({
    where: { id: opportunityId },
    select: {
      id: true,
      isPublic: true,
      status: true,
      workspace: {
        select: {
          ownerId: true,
          book: { select: { categoryId: true } },
          article: { select: { categoryId: true } },
        },
      },
    },
  });
  if (!row || !row.isPublic || row.status !== "OPEN") throw notFound("Opportunity not found");

  const ownerId = row.workspace.ownerId;
  const categoryId = row.workspace.book?.categoryId ?? row.workspace.article?.categoryId ?? null;

  await prisma.opportunityInteraction.upsert({
    where: { userId_opportunityId_kind: { userId, opportunityId, kind } },
    create: { userId, opportunityId, kind, ownerId, categoryId },
    update: { ownerId, categoryId },
  });
  return { opportunityId, kind };
}

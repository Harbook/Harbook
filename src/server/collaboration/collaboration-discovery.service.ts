import type { Prisma } from "@prisma/client";
import type { z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { badRequest } from "@/server/core/errors";
import { ASSIGNABLE_ROLES, type CollaborationFeedFrequencyValue } from "@/config/collaboration";
import { getWorkspaceContext, MEMBER_USER_SELECT, requireCapability } from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import type { updateCollaborationPreferenceSchema } from "./collaboration-discovery.schemas";

export interface CollaborationPreferences {
  isEnabled: boolean;
  preferredRoles: string[];
  preferredCategoryIds: string[];
  skills: string[];
  projectTypes: string[];
  feedFrequency: CollaborationFeedFrequencyValue;
  allowInvitations: boolean;
  showInSuggestions: boolean;
  notifyOnMatch: boolean;
}

export const DEFAULT_COLLABORATION_PREFERENCES: CollaborationPreferences = {
  isEnabled: true,
  preferredRoles: [],
  preferredCategoryIds: [],
  skills: [],
  projectTypes: [],
  feedFrequency: "NORMAL",
  allowInvitations: true,
  showInSuggestions: true,
  notifyOnMatch: true,
};

/** Read path never writes: a missing row simply means "defaults". */
export async function getCollaborationPreferences(
  userId: string,
): Promise<CollaborationPreferences> {
  const row = await prisma.userCollaborationPreference.findUnique({ where: { userId } });
  if (!row) return { ...DEFAULT_COLLABORATION_PREFERENCES };
  return {
    isEnabled: row.isEnabled,
    preferredRoles: row.preferredRoles,
    preferredCategoryIds: row.preferredCategoryIds,
    skills: row.skills,
    projectTypes: row.projectTypes,
    feedFrequency: row.feedFrequency,
    allowInvitations: row.allowInvitations,
    showInSuggestions: row.showInSuggestions,
    notifyOnMatch: row.notifyOnMatch,
  };
}

export async function updateCollaborationPreferences(
  userId: string,
  input: z.infer<typeof updateCollaborationPreferenceSchema>,
): Promise<CollaborationPreferences> {
  const current = await getCollaborationPreferences(userId);

  if (input.preferredCategoryIds && input.preferredCategoryIds.length > 0) {
    const unique = [...new Set(input.preferredCategoryIds)];
    const found = await prisma.category.findMany({
      where: { id: { in: unique }, isActive: true },
      select: { id: true },
    });
    if (found.length !== unique.length) {
      throw badRequest("One or more categories are not available", {
        field: "preferredCategoryIds",
      });
    }
  }

  const merged: CollaborationPreferences = { ...current };
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) {
      (merged as unknown as Record<string, unknown>)[key] = value;
    }
  }

  const data = {
    isEnabled: merged.isEnabled,
    preferredRoles: merged.preferredRoles,
    preferredCategoryIds: merged.preferredCategoryIds,
    skills: merged.skills,
    projectTypes: merged.projectTypes,
    feedFrequency: merged.feedFrequency,
    allowInvitations: merged.allowInvitations,
    showInSuggestions: merged.showInSuggestions,
    notifyOnMatch: merged.notifyOnMatch,
  };

  await prisma.userCollaborationPreference.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  });
  return merged;
}

// ----------------------------- Opportunity audience -----------------------------

async function projectNeeds(workspaceId: string) {
  const workspace = await prisma.collaborationWorkspace.findUnique({
    where: { id: workspaceId },
    select: {
      ownerId: true,
      book: { select: { categoryId: true } },
      article: { select: { categoryId: true } },
      opportunity: {
        select: {
          id: true,
          skills: true,
          roles: { where: { isOpen: true }, select: { grantedRole: true, skills: true } },
        },
      },
    },
  });
  if (!workspace?.opportunity) return null;

  const roles: string[] = [...new Set(workspace.opportunity.roles.map((role) => role.grantedRole))];
  const skills = [
    ...new Set([
      ...workspace.opportunity.skills,
      ...workspace.opportunity.roles.flatMap((role) => role.skills),
    ]),
  ];
  const categoryId = workspace.book?.categoryId ?? workspace.article?.categoryId ?? null;
  return {
    ownerId: workspace.ownerId,
    opportunityId: workspace.opportunity.id,
    roles,
    skills,
    categoryId,
  };
}

async function findMatchTargets(workspaceId: string, excludeUserId: string, limit: number) {
  const needs = await projectNeeds(workspaceId);
  if (!needs) return [];

  const or: Prisma.UserCollaborationPreferenceWhereInput[] = [];
  if (needs.roles.length) or.push({ preferredRoles: { hasSome: needs.roles } });
  if (needs.skills.length) or.push({ skills: { hasSome: needs.skills } });
  if (needs.categoryId) or.push({ preferredCategoryIds: { has: needs.categoryId } });
  if (or.length === 0) return [];

  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId, status: "ACTIVE" },
    select: { userId: true },
  });
  const excluded = [...new Set([excludeUserId, needs.ownerId, ...members.map((m) => m.userId)])];

  const rows = await prisma.userCollaborationPreference.findMany({
    where: {
      isEnabled: true,
      notifyOnMatch: true,
      userId: { notIn: excluded },
      user: { status: "ACTIVE" },
      OR: or,
    },
    take: limit,
    select: { userId: true },
  });
  return rows.map((row) => row.userId);
}

async function openApplicantIds(workspaceId: string) {
  const rows = await prisma.collaborationApplication.findMany({
    where: {
      workspaceId,
      status: { in: ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "SHORTLISTED", "CHANGES_REQUESTED"] },
    },
    select: { applicantId: true },
  });
  return [...new Set(rows.map((row) => row.applicantId))];
}

/** Read side of the fan-out — call BEFORE opening the write transaction. */
export async function collectOpportunityAudience(
  workspaceId: string,
  actorId: string,
  options: { goesLive: boolean; hasDeadline: boolean },
): Promise<{ matchTargets: string[]; applicants: string[] }> {
  const [matchTargets, applicants] = await Promise.all([
    options.goesLive ? findMatchTargets(workspaceId, actorId, 50) : Promise.resolve([]),
    options.hasDeadline ? openApplicantIds(workspaceId) : Promise.resolve([]),
  ]);
  return { matchTargets, applicants };
}

const DEADLINE_LEAD_MS = 48 * 60 * 60 * 1000;

/** Shared by the opportunity save path and the application submit path. */
export async function queueApplicationDeadlineReminder(
  tx: Prisma.TransactionClient,
  activityId: string,
  input: {
    workspaceId: string;
    actorId: string;
    opportunityId: string;
    deadline: Date;
    targets: string[];
  },
): Promise<void> {
  if (input.targets.length === 0) return;
  const fireAt = new Date(input.deadline.getTime() - DEADLINE_LEAD_MS);
  if (fireAt.getTime() <= Date.now()) return;

  await queueCollaborationEvent(
    tx,
    activityId,
    {
      event: "opportunity.deadline_approaching",
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      targets: input.targets,
      data: { opportunityId: input.opportunityId, deadline: input.deadline.toISOString() },
    },
    {
      availableAt: fireAt,
      idempotencyKey: `collab:opp-deadline:${input.opportunityId}:${input.deadline.getTime()}`,
    },
  );
}

/** Write side — enqueued inside the same transaction as the mutation. */
export async function queueOpportunityAudienceEvents(
  tx: Prisma.TransactionClient,
  activityId: string,
  input: {
    workspaceId: string;
    actorId: string;
    opportunityId: string;
    deadline: Date | null;
    matchTargets: string[];
    applicants: string[];
  },
): Promise<void> {
  if (input.matchTargets.length > 0) {
    await queueCollaborationEvent(
      tx,
      activityId,
      {
        event: "opportunity.matched",
        workspaceId: input.workspaceId,
        actorId: input.actorId,
        targets: input.matchTargets,
        data: { opportunityId: input.opportunityId },
      },
      { idempotencyKey: `collab:opp-match:${activityId}` },
    );
  }
  if (input.deadline) {
    await queueApplicationDeadlineReminder(tx, activityId, {
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      opportunityId: input.opportunityId,
      deadline: input.deadline,
      targets: input.applicants,
    });
  }
}

// ----------------------------- Suggested contributors -----------------------------

export interface SuggestedContributor {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  bio: string | null;
  skills: string[];
  preferredRoles: string[];
  matchReasons: Array<"ROLE" | "SKILL" | "CATEGORY">;
  portfolio: { articles: number; books: number };
  memberSince: string;
}

/**
 * Owner-side discovery. Only users who opted into suggestions AND invitations
 * are returned, and only public profile data plus self-declared skills.
 */
export async function listSuggestedContributors(
  workspaceId: string,
  userId: string,
): Promise<{ contributors: SuggestedContributor[]; needsDeclared: boolean }> {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "members.invite");

  const needs = await projectNeeds(workspaceId);
  if (!needs) return { contributors: [], needsDeclared: false };

  const or: Prisma.UserCollaborationPreferenceWhereInput[] = [];
  if (needs.roles.length) or.push({ preferredRoles: { hasSome: needs.roles } });
  if (needs.skills.length) or.push({ skills: { hasSome: needs.skills } });
  if (needs.categoryId) or.push({ preferredCategoryIds: { has: needs.categoryId } });
  if (or.length === 0) return { contributors: [], needsDeclared: false };

  const [members, pendingInvitations] = await Promise.all([
    prisma.workspaceMember.findMany({
      where: { workspaceId, status: "ACTIVE" },
      select: { userId: true },
    }),
    prisma.workspaceInvitation.findMany({
      where: { workspaceId, status: "PENDING", inviteeId: { not: null } },
      select: { inviteeId: true },
    }),
  ]);
  const excluded = [
    ...new Set([
      userId,
      needs.ownerId,
      ...members.map((m) => m.userId),
      ...pendingInvitations.map((i) => i.inviteeId).filter((id): id is string => Boolean(id)),
    ]),
  ];

  const rows = await prisma.userCollaborationPreference.findMany({
    where: {
      isEnabled: true,
      showInSuggestions: true,
      allowInvitations: true,
      userId: { notIn: excluded },
      user: { status: "ACTIVE" },
      OR: or,
    },
    take: 24,
    include: {
      user: {
        select: {
          ...MEMBER_USER_SELECT,
          bio: true,
          createdAt: true,
          _count: {
            select: {
              articles: { where: { status: "PUBLISHED" } },
              books: { where: { status: "PUBLISHED" } },
            },
          },
        },
      },
    },
  });

  const contributors = rows.map((row) => {
    const reasons: Array<"ROLE" | "SKILL" | "CATEGORY"> = [];
    if (row.preferredRoles.some((role) => needs.roles.includes(role))) reasons.push("ROLE");
    if (row.skills.some((skill) => needs.skills.includes(skill))) reasons.push("SKILL");
    if (needs.categoryId && row.preferredCategoryIds.includes(needs.categoryId))
      reasons.push("CATEGORY");
    return {
      id: row.user.id,
      username: row.user.username,
      name: row.user.name,
      avatarUrl: row.user.avatarUrl,
      bio: row.user.bio,
      skills: row.skills,
      preferredRoles: row.preferredRoles.filter((role) =>
        (ASSIGNABLE_ROLES as readonly string[]).includes(role),
      ),
      matchReasons: reasons,
      portfolio: { articles: row.user._count.articles, books: row.user._count.books },
      memberSince: row.user.createdAt.toISOString(),
    };
  });

  return { contributors, needsDeclared: true };
}

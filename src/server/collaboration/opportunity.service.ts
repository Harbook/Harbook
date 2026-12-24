import type { Prisma } from "@prisma/client";
import type { z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { badRequest, conflict, notFound } from "@/server/core/errors";
import {
  getWorkspaceContext,
  MEMBER_USER_SELECT,
  recordActivity,
  requireCapability,
  requireWorkspaceChapter,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import { workspaceSettingsSchema } from "./collaboration.schemas";
import type {
  createOpportunityRoleSchema,
  opportunityStatusSchema,
  updateOpportunityRoleSchema,
  upsertOpportunitySchema,
} from "./collaboration-opportunity.schemas";
import {
  collectOpportunityAudience,
  queueOpportunityAudienceEvents,
} from "./collaboration-discovery.service";

const ROLE_INCLUDE = {
  chapter: { select: { id: true, title: true, orderIndex: true } },
  customRole: { select: { id: true, name: true } },
} satisfies Prisma.OpportunityRoleInclude;

type RoleRow = Prisma.OpportunityRoleGetPayload<{ include: typeof ROLE_INCLUDE }>;

function mapRole(row: RoleRow) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    grantedRole: row.grantedRole,
    customRole: row.customRole,
    chapter: row.chapter,
    expectedContribution: row.expectedContribution,
    skills: row.skills,
    slots: row.slots,
    filledCount: row.filledCount,
    isOpen: row.isOpen,
    sortOrder: row.sortOrder,
  };
}

export async function getWorkspaceOpportunity(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");

  const row = await prisma.collaborationOpportunity.findUnique({
    where: { workspaceId },
    include: { roles: { orderBy: { sortOrder: "asc" }, include: ROLE_INCLUDE } },
  });

  return {
    canManage: ctx.capabilities.has("opportunity.manage"),
    allowJoinRequests: ctx.settings.membership.allowJoinRequests,
    memberCount: await prisma.workspaceMember.count({ where: { workspaceId, status: "ACTIVE" } }),
    opportunity: row
      ? {
          id: row.id,
          title: row.title,
          summary: row.summary,
          description: row.description,
          status: row.status,
          isPublic: row.isPublic,
          acceptingApplications: row.acceptingApplications,
          deadline: row.deadline?.toISOString() ?? null,
          maxContributors: row.maxContributors,
          skills: row.skills,
          instructions: row.instructions,
          publishedAt: row.publishedAt?.toISOString() ?? null,
          updatedAt: row.updatedAt.toISOString(),
          roles: row.roles.map(mapRole),
        }
      : null,
  };
}

/**
 * Create or update the project's single opportunity.
 *
 * Going public + accepting applications also enables the workspace's existing
 * join-request channel, so the Feed CTA is a real, working path. This is an
 * explicit owner action — never a silent governance change.
 */
export async function upsertOpportunity(
  workspaceId: string,
  userId: string,
  input: z.infer<typeof upsertOpportunitySchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "opportunity.manage");

  const deadline = input.deadline ? new Date(input.deadline) : null;
  if (deadline && deadline.getTime() <= Date.now()) {
    throw badRequest("Deadline must be in the future", { field: "deadline" });
  }

  const goesLive = input.isPublic && input.acceptingApplications;
  const audience = await collectOpportunityAudience(workspaceId, userId, {
    goesLive,
    hasDeadline: deadline !== null,
  });

  return prisma.$transaction(async (tx) => {
    const existing = await tx.collaborationOpportunity.findUnique({
      where: { workspaceId },
      select: { id: true, publishedAt: true, status: true },
    });

    const data = {
      title: input.title,
      summary: input.summary,
      description: input.description ?? null,
      isPublic: input.isPublic,
      acceptingApplications: input.acceptingApplications,
      deadline,
      maxContributors: input.maxContributors ?? null,
      skills: input.skills,
      instructions: input.instructions ?? null,
    };

    const row = existing
      ? await tx.collaborationOpportunity.update({
          where: { id: existing.id },
          data: {
            ...data,
            ...(goesLive && existing.status === "DRAFT" ? { status: "OPEN" as const } : {}),
            ...(goesLive && !existing.publishedAt ? { publishedAt: new Date() } : {}),
          },
          include: { roles: { orderBy: { sortOrder: "asc" }, include: ROLE_INCLUDE } },
        })
      : await tx.collaborationOpportunity.create({
          data: {
            ...data,
            workspaceId,
            createdById: userId,
            status: goesLive ? "OPEN" : "DRAFT",
            publishedAt: goesLive ? new Date() : null,
          },
          include: { roles: { orderBy: { sortOrder: "asc" }, include: ROLE_INCLUDE } },
        });

    if (goesLive && !ctx.settings.membership.allowJoinRequests) {
      const settings = workspaceSettingsSchema.parse({
        ...ctx.settings,
        membership: { ...ctx.settings.membership, allowJoinRequests: true },
      });
      await tx.collaborationWorkspace.update({
        where: { id: workspaceId },
        data: { settings: settings as unknown as Prisma.InputJsonValue },
      });
    }

    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: existing ? "opportunity.updated" : "opportunity.created",
      entityType: "opportunity",
      entityId: row.id,
      payload: { status: row.status, isPublic: row.isPublic },
    });
    if (goesLive) {
      await queueCollaborationEvent(tx, activity.id, {
        event: "opportunity.published",
        workspaceId,
        actorId: userId,
        targets: [ctx.workspace.ownerId],
        data: { opportunityId: row.id },
      });
    }
    await queueOpportunityAudienceEvents(tx, activity.id, {
      workspaceId,
      actorId: userId,
      opportunityId: row.id,
      deadline,
      matchTargets: audience.matchTargets,
      applicants: audience.applicants,
    });

    return {
      id: row.id,
      title: row.title,
      summary: row.summary,
      description: row.description,
      status: row.status,
      isPublic: row.isPublic,
      acceptingApplications: row.acceptingApplications,
      deadline: row.deadline?.toISOString() ?? null,
      maxContributors: row.maxContributors,
      skills: row.skills,
      instructions: row.instructions,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      updatedAt: row.updatedAt.toISOString(),
      roles: row.roles.map(mapRole),
    };
  });
}

export async function setOpportunityStatus(
  workspaceId: string,
  userId: string,
  input: z.infer<typeof opportunityStatusSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "opportunity.manage");

  const row = await prisma.collaborationOpportunity.findUnique({
    where: { workspaceId },
    select: {
      id: true,
      publishedAt: true,
      deadline: true,
      isPublic: true,
      acceptingApplications: true,
    },
  });
  if (!row) throw notFound("Opportunity not found");

  if (input.status === "OPEN") {
    const openRoles = await prisma.opportunityRole.count({
      where: { opportunityId: row.id, isOpen: true },
    });
    if (openRoles === 0) {
      throw badRequest("Add at least one open role before opening the opportunity");
    }
  }

  const goesLive = input.status === "OPEN" && row.isPublic && row.acceptingApplications;
  const audience = await collectOpportunityAudience(workspaceId, userId, {
    goesLive,
    hasDeadline: row.deadline !== null,
  });

  return prisma.$transaction(async (tx) => {
    const result = await tx.collaborationOpportunity.update({
      where: { id: row.id },
      data: {
        status: input.status,
        ...(input.status === "OPEN" && !row.publishedAt ? { publishedAt: new Date() } : {}),
      },
      select: { id: true, status: true },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "opportunity.status_changed",
      entityType: "opportunity",
      entityId: row.id,
      payload: { status: input.status },
    });
    await queueOpportunityAudienceEvents(tx, activity.id, {
      workspaceId,
      actorId: userId,
      opportunityId: row.id,
      deadline: row.deadline,
      matchTargets: audience.matchTargets,
      applicants: audience.applicants,
    });
    return result;
  });
}

async function requireRole(workspaceId: string, roleId: string) {
  const row = await prisma.opportunityRole.findFirst({
    where: { id: roleId, opportunity: { workspaceId } },
  });
  if (!row) throw notFound("Role not found");
  return row;
}

export async function createOpportunityRole(
  workspaceId: string,
  userId: string,
  input: z.infer<typeof createOpportunityRoleSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "opportunity.manage");

  const opportunity = await prisma.collaborationOpportunity.findUnique({
    where: { workspaceId },
    select: { id: true },
  });
  if (!opportunity) throw badRequest("Create the opportunity before adding roles");

  if (input.chapterId) await requireWorkspaceChapter(workspaceId, input.chapterId);
  if (input.customRoleId) {
    const custom = await prisma.workspaceCustomRole.findFirst({
      where: { id: input.customRoleId, workspaceId },
      select: { id: true },
    });
    if (!custom) throw notFound("Custom role not found");
  }

  const duplicate = await prisma.opportunityRole.findFirst({
    where: { opportunityId: opportunity.id, title: input.title },
    select: { id: true },
  });
  if (duplicate) throw conflict("A role with this title already exists");

  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.opportunityRole.create({
      data: {
        opportunityId: opportunity.id,
        title: input.title,
        description: input.description ?? null,
        grantedRole: input.grantedRole,
        customRoleId: input.customRoleId ?? null,
        chapterId: input.chapterId ?? null,
        expectedContribution: input.expectedContribution ?? null,
        skills: input.skills,
        slots: input.slots,
        sortOrder: input.sortOrder,
      },
      include: ROLE_INCLUDE,
    });
    await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "opportunity.role_added",
      entityType: "opportunity_role",
      entityId: created.id,
      payload: { title: created.title },
    });
    return created;
  });
  return mapRole(row);
}

export async function updateOpportunityRole(
  workspaceId: string,
  userId: string,
  roleId: string,
  input: z.infer<typeof updateOpportunityRoleSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "opportunity.manage");
  const existing = await requireRole(workspaceId, roleId);
  if (input.slots !== undefined && input.slots < existing.filledCount) {
    throw badRequest("Slots cannot be lower than the filled count", { field: "slots" });
  }

  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.opportunityRole.update({
      where: { id: roleId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.expectedContribution !== undefined
          ? { expectedContribution: input.expectedContribution }
          : {}),
        ...(input.skills !== undefined ? { skills: input.skills } : {}),
        ...(input.slots !== undefined ? { slots: input.slots } : {}),
        ...(input.isOpen !== undefined ? { isOpen: input.isOpen } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
      include: ROLE_INCLUDE,
    });
    await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "opportunity.role_updated",
      entityType: "opportunity_role",
      entityId: roleId,
    });
    return updated;
  });
  return mapRole(row);
}

export async function deleteOpportunityRole(workspaceId: string, userId: string, roleId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "opportunity.manage");
  const existing = await requireRole(workspaceId, roleId);
  if (existing.filledCount > 0)
    throw conflict("This role already has contributors; close it instead");

  await prisma.$transaction(async (tx) => {
    await tx.opportunityRole.delete({ where: { id: roleId } });
    await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "opportunity.role_removed",
      entityType: "opportunity_role",
      entityId: roleId,
      payload: { title: existing.title },
    });
  });
  return { id: roleId, deleted: true as const };
}

export { MEMBER_USER_SELECT };

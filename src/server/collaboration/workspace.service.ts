import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { conflict, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import {
  resolveCapabilities,
  type BuiltinRole,
  type Capability,
  type WorkspaceSettings,
} from "@/config/collaboration";
import { getWorkspaceContext, MEMBER_USER_SELECT, recordActivity } from "./collaboration.core";
import { workspaceSettingsSchema } from "./collaboration.schemas";
import type { PaginationQuery } from "@/types/api.types";

const CONTENT_SELECT = {
  id: true,
  title: true,
  slug: true,
  coverImageUrl: true,
  status: true,
} as const;

/**
 * Activate collaboration on an existing Book/Article.
 * Only the content author can create its workspace. The content itself is
 * never modified — publishing/marketplace flows stay untouched (PRD §23).
 */
export async function createWorkspace(
  userId: string,
  input: { bookId?: string; articleId?: string },
) {
  if (input.bookId) {
    const book = await prisma.book.findUnique({
      where: { id: input.bookId },
      select: { id: true, authorId: true },
    });
    if (!book) throw notFound("Book not found");
    if (book.authorId !== userId) throw forbidden("Only the author can enable collaboration");
  } else {
    const article = await prisma.article.findUnique({
      where: { id: input.articleId! },
      select: { id: true, authorId: true },
    });
    if (!article) throw notFound("Article not found");
    if (article.authorId !== userId) throw forbidden("Only the author can enable collaboration");
  }

  const existing = await prisma.collaborationWorkspace.findFirst({
    where: input.bookId ? { bookId: input.bookId } : { articleId: input.articleId! },
    select: { id: true },
  });
  if (existing) throw conflict("Collaboration is already enabled for this content");

  return prisma.$transaction(async (tx) => {
    const workspace = await tx.collaborationWorkspace.create({
      data: {
        targetType: input.bookId ? "BOOK" : "ARTICLE",
        bookId: input.bookId ?? null,
        articleId: input.articleId ?? null,
        ownerId: userId,
        members: { create: { userId, builtinRole: "OWNER", status: "ACTIVE" } },
      },
      select: { id: true, targetType: true, ownerId: true, createdAt: true },
    });
    await recordActivity(tx, {
      workspaceId: workspace.id,
      actorId: userId,
      type: "workspace.created",
    });
    return workspace;
  });
}

/** Projects the viewer owns or actively contributes to. */
export async function listMyWorkspaces(userId: string) {
  const rows = await prisma.collaborationWorkspace.findMany({
    where: {
      archivedAt: null,
      OR: [{ ownerId: userId }, { members: { some: { userId, status: "ACTIVE" } } }],
    },
    orderBy: { updatedAt: "desc" },
    include: {
      book: { select: CONTENT_SELECT },
      article: { select: CONTENT_SELECT },
      members: {
        where: { userId, status: "ACTIVE" },
        select: { builtinRole: true, customRole: { select: { name: true } } },
        take: 1,
      },
      _count: { select: { members: { where: { status: "ACTIVE" } } } },
    },
  });

  return rows.map((w) => ({
    id: w.id,
    targetType: w.targetType,
    isOwner: w.ownerId === userId,
    myRole: w.members[0]?.customRole?.name ?? w.members[0]?.builtinRole ?? null,
    memberCount: w._count.members,
    content: w.book ?? w.article,
    updatedAt: w.updatedAt.toISOString(),
    createdAt: w.createdAt.toISOString(),
  }));
}

/**
 * Workspace overview (PRD §3.2). Members get the full dashboard payload.
 * Non-members get a minimal public preview ONLY when the owner enabled
 * public join requests — otherwise NOT_FOUND (no existence leak).
 */
export async function getWorkspaceOverview(workspaceId: string, userId: string) {
  const workspace = await prisma.collaborationWorkspace.findUnique({
    where: { id: workspaceId },
    include: {
      owner: { select: MEMBER_USER_SELECT },
      customRoles: { orderBy: { createdAt: "asc" } },
      members: { where: { userId, status: "ACTIVE" }, include: { customRole: true }, take: 1 },
    },
  });
  if (!workspace || workspace.archivedAt) throw notFound("Workspace not found");

  const settings = workspaceSettingsSchema.parse(workspace.settings ?? {});
  const member = workspace.members[0];

  const contentPromise = workspace.bookId
    ? prisma.book.findUnique({
        where: { id: workspace.bookId },
        select: { ...CONTENT_SELECT, description: true },
      })
    : prisma.article.findUnique({
        where: { id: workspace.articleId! },
        select: { ...CONTENT_SELECT, excerpt: true },
      });

  if (!member) {
    if (!settings.membership.allowJoinRequests) throw notFound("Workspace not found");
    const [content, memberCount, pending] = await Promise.all([
      contentPromise,
      prisma.workspaceMember.count({ where: { workspaceId, status: "ACTIVE" } }),
      prisma.workspaceJoinRequest.findFirst({
        where: { workspaceId, userId, status: "PENDING" },
        select: { id: true },
      }),
    ]);
    return {
      visibility: "public" as const,
      workspace: { id: workspace.id, targetType: workspace.targetType },
      content: content ? { title: content.title, coverImageUrl: content.coverImageUrl } : null,
      memberCount,
      hasPendingRequest: pending !== null,
    };
  }

  const capabilities = resolveCapabilities(
    member.builtinRole as BuiltinRole,
    member.customRole?.permissions,
  );
  const now = new Date();

  const [
    content,
    members,
    pendingInvitations,
    pendingJoinRequests,
    recentActivity,
    chapterTotal,
    chapterPublished,
  ] = await Promise.all([
    contentPromise,
    prisma.workspaceMember.findMany({
      where: { workspaceId, status: "ACTIVE" },
      orderBy: { joinedAt: "asc" },
      include: {
        user: { select: MEMBER_USER_SELECT },
        customRole: { select: { id: true, name: true } },
      },
    }),
    prisma.workspaceInvitation.count({
      where: { workspaceId, status: "PENDING", expiresAt: { gt: now } },
    }),
    prisma.workspaceJoinRequest.count({ where: { workspaceId, status: "PENDING" } }),
    prisma.workspaceActivity.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { actor: { select: MEMBER_USER_SELECT } },
    }),
    workspace.bookId
      ? prisma.chapter.count({ where: { bookId: workspace.bookId } })
      : Promise.resolve(0),
    workspace.bookId
      ? prisma.chapter.count({ where: { bookId: workspace.bookId, status: "PUBLISHED" } })
      : Promise.resolve(0),
  ]);

  const mappedContent = content
    ? {
        id: content.id,
        title: content.title,
        slug: content.slug,
        coverImageUrl: content.coverImageUrl,
        status: content.status,
        description: "description" in content ? content.description : content.excerpt,
      }
    : null;

  return {
    visibility: "member" as const,
    workspace: {
      id: workspace.id,
      targetType: workspace.targetType,
      ownerId: workspace.ownerId,
      createdAt: workspace.createdAt.toISOString(),
      updatedAt: workspace.updatedAt.toISOString(),
    },
    content: mappedContent,
    owner: workspace.owner,
    settings,
    isOwner: workspace.ownerId === userId,
    capabilities: Array.from(capabilities) as Capability[],
    customRoles: workspace.customRoles.map((r) => ({
      id: r.id,
      name: r.name,
      permissions: r.permissions,
    })),
    members: members.map((m) => ({
      id: m.id,
      user: m.user,
      builtinRole: m.builtinRole,
      customRole: m.customRole,
      joinedAt: m.joinedAt.toISOString(),
    })),
    counts: {
      members: members.length,
      pendingInvitations,
      pendingJoinRequests,
      chapters: chapterTotal,
      publishedChapters: chapterPublished,
    },
    recentActivity: recentActivity.map(mapActivity),
  };
}

function mapActivity(a: {
  id: string;
  type: string;
  entityType: string | null;
  entityId: string | null;
  payload: Prisma.JsonValue;
  createdAt: Date;
  actor: { id: string; username: string; name: string | null; avatarUrl: string | null } | null;
}) {
  return {
    id: a.id,
    type: a.type,
    actor: a.actor,
    entityType: a.entityType,
    entityId: a.entityId,
    payload: a.payload,
    createdAt: a.createdAt.toISOString(),
  };
}

export async function updateWorkspaceSettings(
  workspaceId: string,
  userId: string,
  settings: WorkspaceSettings,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);

  if (!ctx.capabilities.has("workspace.settings")) {
    throw forbidden();
  }

  const parsed = workspaceSettingsSchema.parse(settings);

  await prisma.$transaction(async (tx) => {
    await tx.collaborationWorkspace.update({
      where: { id: workspaceId },
      data: { settings: parsed as unknown as Prisma.InputJsonValue },
    });

    await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "workspace.settings_updated",
    });
  });

  return parsed;
}

export async function listWorkspaceActivity(
  workspaceId: string,
  userId: string,
  query: PaginationQuery,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  if (!ctx.capabilities.has("content.read")) throw forbidden();

  const { page, pageSize, skip, take } = getPagination(query);
  const [rows, total] = await Promise.all([
    prisma.workspaceActivity.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: { actor: { select: MEMBER_USER_SELECT } },
    }),
    prisma.workspaceActivity.count({ where: { workspaceId } }),
  ]);
  return paginatedResult(rows.map(mapActivity), total, page, pageSize);
}

// ----------------------------- Custom roles (PRD §4.2) -----------------------------

export async function listCustomRoles(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  if (!ctx.capabilities.has("content.read")) throw forbidden();
  return ctx.workspace.id
    ? prisma.workspaceCustomRole.findMany({
        where: { workspaceId },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, permissions: true, createdAt: true },
      })
    : [];
}

export async function createCustomRole(
  workspaceId: string,
  userId: string,
  input: { name: string; permissions: Capability[] },
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  if (!ctx.capabilities.has("workspace.settings")) throw forbidden();

  const duplicate = await prisma.workspaceCustomRole.findUnique({
    where: { workspaceId_name: { workspaceId, name: input.name } },
    select: { id: true },
  });
  if (duplicate) throw conflict("A role with this name already exists");

  return prisma.$transaction(async (tx) => {
    const role = await tx.workspaceCustomRole.create({
      data: { workspaceId, name: input.name, permissions: input.permissions },
      select: { id: true, name: true, permissions: true },
    });
    await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "role.created",
      entityType: "role",
      entityId: role.id,
      payload: { name: role.name },
    });
    return role;
  });
}

export async function deleteCustomRole(workspaceId: string, userId: string, roleId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  if (!ctx.capabilities.has("workspace.settings")) throw forbidden();

  const role = await prisma.workspaceCustomRole.findFirst({ where: { id: roleId, workspaceId } });
  if (!role) throw notFound("Role not found");

  // Members fall back to their builtin role via onDelete: SetNull.
  await prisma.$transaction(async (tx) => {
    await tx.workspaceCustomRole.delete({ where: { id: roleId } });
    await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "role.deleted",
      entityType: "role",
      entityId: roleId,
      payload: { name: role.name },
    });
  });
  return { id: roleId, deleted: true as const };
}

/** Compact collaboration counters for the member dashboard. Never throws. */
export async function getCollaborationDashboardSummary(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  const email = user?.email.toLowerCase() ?? null;
  const now = new Date();
  const openMr = ["MERGED", "CLOSED", "REJECTED"] as const;

  const [owned, contributing, invitations, assignments, reviewRequests, myRequests] =
    await Promise.all([
      prisma.collaborationWorkspace.count({ where: { ownerId: userId, archivedAt: null } }),
      prisma.workspaceMember.count({
        where: {
          userId,
          status: "ACTIVE",
          workspace: { archivedAt: null, ownerId: { not: userId } },
        },
      }),
      prisma.workspaceInvitation.count({
        where: {
          status: "PENDING",
          expiresAt: { gt: now },
          workspace: { archivedAt: null },
          OR: [{ inviteeId: userId }, ...(email ? [{ email }] : [])],
        },
      }),
      prisma.chapterAssignment.count({
        where: { assigneeId: userId, status: { notIn: ["COMPLETED", "CANCELLED"] } },
      }),
      prisma.mergeRequest.count({
        where: { reviewers: { some: { userId } }, status: { notIn: [...openMr] } },
      }),
      prisma.mergeRequest.count({ where: { authorId: userId, status: { notIn: [...openMr] } } }),
    ]);

  return {
    owned,
    contributing,
    invitations,
    assignments,
    reviewRequests,
    myRequests,
    hasActivity: owned + contributing + invitations + assignments + reviewRequests + myRequests > 0,
  };
}

import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { forbidden, notFound } from "@/server/core/errors";
import { resolveCapabilities, type BuiltinRole, type Capability } from "@/config/collaboration";
import { workspaceSettingsSchema } from "./collaboration.schemas";

export const MEMBER_USER_SELECT = {
  id: true,
  username: true,
  name: true,
  avatarUrl: true,
} as const;

export const INVITATION_TTL_DAYS = 7;

/**
 * Loads workspace + active membership for the viewer.
 * Non-members get NOT_FOUND (never FORBIDDEN) so private workspace
 * existence cannot be probed by guessing ids (PRD §20/§21).
 */
export async function getWorkspaceContext(workspaceId: string, userId: string) {
  const workspace = await prisma.collaborationWorkspace.findUnique({
    where: { id: workspaceId },
    include: {
      members: { where: { userId, status: "ACTIVE" }, include: { customRole: true }, take: 1 },
    },
  });

  if (!workspace || workspace.archivedAt) throw notFound("Workspace not found");
  const member = workspace.members[0];
  if (!member) throw notFound("Workspace not found");

  return {
    workspace,
    member,
    capabilities: resolveCapabilities(
      member.builtinRole as BuiltinRole,
      member.customRole?.permissions,
    ),
    settings: workspaceSettingsSchema.parse(workspace.settings ?? {}),
    isOwner: workspace.ownerId === userId,
  };
}

export type WorkspaceContext = Awaited<ReturnType<typeof getWorkspaceContext>>;

export function requireCapability(ctx: WorkspaceContext, capability: Capability): void {
  if (!ctx.capabilities.has(capability))
    throw forbidden("You do not have permission for this action");
}

/** Every collaboration mutation records an auditable activity entry (PRD §3.3). */
export async function recordActivity(
  tx: Prisma.TransactionClient,
  entry: {
    workspaceId: string;
    actorId: string | null;
    type: string;
    entityType?: string;
    entityId?: string;
    payload?: Prisma.InputJsonValue;
  },
): Promise<{ id: string }> {
  const row = await tx.workspaceActivity.create({
    data: {
      workspaceId: entry.workspaceId,
      actorId: entry.actorId,
      type: entry.type,
      entityType: entry.entityType ?? null,
      entityId: entry.entityId ?? null,
      payload: entry.payload ?? {},
    },
    select: { id: true },
  });
  return row;
}

/** Active members holding a capability — used to fan out notifications. */
export async function membersWithCapability(
  workspaceId: string,
  capability: Capability,
): Promise<string[]> {
  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId, status: "ACTIVE" },
    include: { customRole: { select: { permissions: true } } },
  });
  return members
    .filter((m) =>
      resolveCapabilities(m.builtinRole as BuiltinRole, m.customRole?.permissions).has(capability),
    )
    .map((m) => m.userId);
}

/** Guards against cross-workspace resource access (IDOR). */
export async function requireWorkspaceChapter(workspaceId: string, chapterId: string) {
  const workspace = await prisma.collaborationWorkspace.findUnique({
    where: { id: workspaceId },
    select: { bookId: true },
  });
  if (!workspace?.bookId) throw notFound("Chapter not found");
  const chapter = await prisma.chapter.findFirst({
    where: { id: chapterId, bookId: workspace.bookId },
    select: { id: true, bookId: true, status: true, updatedAt: true },
  });
  if (!chapter) throw notFound("Chapter not found");
  return chapter;
}

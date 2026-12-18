import type { z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { conflict, forbidden, notFound } from "@/server/core/errors";
import { generateSecureToken, hashToken } from "@/lib/crypto";
import { absoluteUrl } from "@/lib/utils";
import { sendEmail, renderAuthEmail } from "@/server/notifications/email.service";
import { createLogger } from "@/server/core/logger";
import { resolveCapabilities, type AssignableRole, type BuiltinRole } from "@/config/collaboration";
import {
  getWorkspaceContext,
  INVITATION_TTL_DAYS,
  MEMBER_USER_SELECT,
  recordActivity,
  requireCapability,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import { workspaceSettingsSchema } from "./collaboration.schemas";
import type { inviteMemberSchema } from "./collaboration.schemas";

const logger = createLogger("collaboration:membership");
type InviteInput = z.infer<typeof inviteMemberSchema>;

export async function listMembers(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");

  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId, status: "ACTIVE" },
    orderBy: { joinedAt: "asc" },
    include: {
      user: { select: MEMBER_USER_SELECT },
      customRole: { select: { id: true, name: true } },
    },
  });
  return members.map((m) => ({
    id: m.id,
    user: m.user,
    builtinRole: m.builtinRole,
    customRole: m.customRole,
    joinedAt: m.joinedAt.toISOString(),
  }));
}

/** Invite by username or email. Invite policy is enforced server-side (PRD §16). */
export async function inviteMember(workspaceId: string, inviterId: string, input: InviteInput) {
  const ctx = await getWorkspaceContext(workspaceId, inviterId);

  const policy = ctx.settings.membership.whoCanInvite;
  if (policy === "OWNER" && !ctx.isOwner) throw forbidden("Only the owner can invite members");
  if (policy === "MANAGERS") requireCapability(ctx, "members.invite");
  if (
    policy === "ALL_CONTRIBUTORS" &&
    ctx.member.builtinRole === "VIEWER" &&
    !ctx.capabilities.has("members.invite")
  ) {
    throw forbidden("Viewers cannot invite members");
  }

  const invitee = input.username
    ? await prisma.user.findUnique({
        where: { username: input.username },
        select: { id: true, status: true },
      })
    : null;
  if (input.username && (!invitee || invitee.status !== "ACTIVE")) throw notFound("User not found");

  const email = input.email ?? null;

  if (invitee) {
    const existingMember = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: invitee.id } },
      select: { status: true },
    });
    if (existingMember?.status === "ACTIVE") throw conflict("User is already a member");
  }

  const duplicate = await prisma.workspaceInvitation.findFirst({
    where: {
      workspaceId,
      status: "PENDING",
      expiresAt: { gt: new Date() },
      OR: [...(invitee ? [{ inviteeId: invitee.id }] : []), ...(email ? [{ email }] : [])],
    },
    select: { id: true },
  });
  if (duplicate) throw conflict("A pending invitation already exists for this user");

  // Secure token: raw value goes to the link/email once; only the hash is stored.
  const token = generateSecureToken(32);
  const expiresAt = new Date(Date.now() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);

  const invitation = await prisma.$transaction(async (tx) => {
    const created = await tx.workspaceInvitation.create({
      data: {
        workspaceId,
        inviterId,
        inviteeId: invitee?.id ?? null,
        email,
        builtinRole: input.role,
        message: input.message ?? null,
        tokenHash: hashToken(token),
        expiresAt,
      },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: inviterId,
      type: "member.invited",
      entityType: "invitation",
      entityId: created.id,
      payload: { role: input.role, username: input.username ?? null, email },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "invitation.created",
      workspaceId,
      actorId: inviterId,
      targets: invitee ? [invitee.id] : [],
      data: { invitationId: created.id, role: input.role },
    });
    return created;
  });

  // Email-only invite: deliver the link through the existing email service.
  if (email && !invitee) {
    const { html, text } = renderAuthEmail({
      title: "You are invited to collaborate on Harbook",
      body:
        input.message ?? "A project owner invited you to join their collaborative writing project.",
      actionUrl: absoluteUrl(`/collaboration/invitations/${token}`),
      actionLabel: "View invitation",
    });
    await sendEmail({ to: email, subject: "Collaboration invitation — Harbook", html, text }).catch(
      (error) => logger.warn({ err: error, email }, "Invitation email failed"),
    );
  }

  return {
    invitation: {
      id: invitation.id,
      status: invitation.status,
      role: invitation.builtinRole,
      expiresAt: invitation.expiresAt.toISOString(),
    },
    token,
    invitePath: `/collaboration/invitations/${token}`,
  };
}

export async function listInvitations(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "members.invite");

  // Lazy expiry sweep keeps invitation states honest without a cron job.
  await prisma.workspaceInvitation.updateMany({
    where: { workspaceId, status: "PENDING", expiresAt: { lt: new Date() } },
    data: { status: "EXPIRED" },
  });

  const rows = await prisma.workspaceInvitation.findMany({
    where: { workspaceId, status: "PENDING" },
    orderBy: { createdAt: "desc" },
    include: { inviter: { select: MEMBER_USER_SELECT }, invitee: { select: MEMBER_USER_SELECT } },
  });
  return rows.map((i) => ({
    id: i.id,
    role: i.builtinRole,
    email: i.email,
    message: i.message,
    inviter: i.inviter,
    invitee: i.invitee,
    expiresAt: i.expiresAt.toISOString(),
    createdAt: i.createdAt.toISOString(),
  }));
}

export async function revokeInvitation(workspaceId: string, userId: string, invitationId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "members.manage");

  const invitation = await prisma.workspaceInvitation.findFirst({
    where: { id: invitationId, workspaceId },
  });
  if (!invitation) throw notFound("Invitation not found");
  if (invitation.status !== "PENDING") throw conflict("Invitation is no longer pending");

  await prisma.$transaction(async (tx) => {
    await tx.workspaceInvitation.update({
      where: { id: invitationId },
      data: { status: "REVOKED" },
    });
    await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "invitation.revoked",
      entityType: "invitation",
      entityId: invitationId,
    });
  });
  return { id: invitationId, status: "REVOKED" as const };
}

/** Invitations addressed to the viewer (by user id or matching email). */
export async function listMyInvitations(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  const email = user?.email.toLowerCase() ?? null;
  const targets = [{ inviteeId: userId }, ...(email ? [{ email }] : [])];

  await prisma.workspaceInvitation.updateMany({
    where: { status: "PENDING", expiresAt: { lt: new Date() }, OR: targets },
    data: { status: "EXPIRED" },
  });

  const rows = await prisma.workspaceInvitation.findMany({
    where: { status: "PENDING", expiresAt: { gt: new Date() }, OR: targets },
    orderBy: { createdAt: "desc" },
    include: {
      inviter: { select: MEMBER_USER_SELECT },
      workspace: {
        select: {
          id: true,
          targetType: true,
          archivedAt: true,
          book: { select: { id: true, title: true, coverImageUrl: true } },
          article: { select: { id: true, title: true, coverImageUrl: true } },
        },
      },
    },
  });
  return rows
    .filter((i) => !i.workspace.archivedAt)
    .map((i) => ({
      id: i.id,
      role: i.builtinRole,
      message: i.message,
      inviter: i.inviter,
      workspace: {
        id: i.workspace.id,
        targetType: i.workspace.targetType,
        content: i.workspace.book ?? i.workspace.article,
      },
      expiresAt: i.expiresAt.toISOString(),
      createdAt: i.createdAt.toISOString(),
    }));
}

/** Accept/decline via secure token OR by invitation id (invitee-only). */
export async function respondToInvitation(
  userId: string,
  input: { token: string; accept: boolean } | { invitationId: string; accept: boolean },
) {
  const invitation =
    "token" in input
      ? await prisma.workspaceInvitation.findUnique({
          where: { tokenHash: hashToken(input.token) },
          include: { workspace: { select: { id: true, ownerId: true, archivedAt: true } } },
        })
      : await prisma.workspaceInvitation.findUnique({
          where: { id: input.invitationId },
          include: { workspace: { select: { id: true, ownerId: true, archivedAt: true } } },
        });
  if (!invitation || invitation.workspace.archivedAt) throw notFound("Invitation not found");
  if (invitation.status !== "PENDING") throw conflict("Invitation is no longer pending");

  if (invitation.expiresAt.getTime() < Date.now()) {
    await prisma.workspaceInvitation.update({
      where: { id: invitation.id },
      data: { status: "EXPIRED" },
    });
    throw conflict("Invitation has expired");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true },
  });
  if (!user) throw notFound("User not found");

  const allowed = invitation.inviteeId
    ? invitation.inviteeId === userId
    : invitation.email?.toLowerCase() === user.email.toLowerCase();
  if (!allowed) {
    // IDOR-safe: id-based lookups by non-invitees reveal nothing.
    throw "token" in input
      ? forbidden("This invitation was issued to a different account")
      : notFound("Invitation not found");
  }

  const accept = input.accept;

  if (!accept) {
    await prisma.$transaction(async (tx) => {
      await tx.workspaceInvitation.update({
        where: { id: invitation.id },
        data: { status: "DECLINED", respondedAt: new Date(), inviteeId: userId },
      });
      const activity = await recordActivity(tx, {
        workspaceId: invitation.workspaceId,
        actorId: userId,
        type: "invitation.declined",
        entityType: "invitation",
        entityId: invitation.id,
      });
      await queueCollaborationEvent(tx, activity.id, {
        event: "invitation.declined",
        workspaceId: invitation.workspaceId,
        actorId: userId,
        targets: [invitation.inviterId],
      });
    });
    return { status: "DECLINED" as const, workspaceId: invitation.workspaceId };
  }

  await prisma.$transaction(async (tx) => {
    const existing = await tx.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: invitation.workspaceId, userId } },
      select: { status: true },
    });
    if (!existing || existing.status !== "ACTIVE") {
      await tx.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId: invitation.workspaceId, userId } },
        create: {
          workspaceId: invitation.workspaceId,
          userId,
          builtinRole: invitation.builtinRole,
          customRoleId: invitation.customRoleId,
          status: "ACTIVE",
        },
        update: {
          status: "ACTIVE",
          builtinRole: invitation.builtinRole,
          customRoleId: invitation.customRoleId,
          joinedAt: new Date(),
        },
      });
    }
    await tx.workspaceInvitation.update({
      where: { id: invitation.id },
      data: { status: "ACCEPTED", respondedAt: new Date(), inviteeId: userId },
    });
    const activity = await recordActivity(tx, {
      workspaceId: invitation.workspaceId,
      actorId: userId,
      type: "member.joined",
      entityType: "member",
      entityId: userId,
      payload: { role: invitation.builtinRole },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "member.joined",
      workspaceId: invitation.workspaceId,
      actorId: userId,
      targets: [...new Set([invitation.inviterId, invitation.workspace.ownerId])],
      data: { role: invitation.builtinRole },
    });
  });

  return { status: "ACCEPTED" as const, workspaceId: invitation.workspaceId };
}

/** Public join request — only when the workspace allows it (server-enforced). */
export async function requestToJoin(workspaceId: string, userId: string, message?: string) {
  const workspace = await prisma.collaborationWorkspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, ownerId: true, archivedAt: true, settings: true },
  });
  if (!workspace || workspace.archivedAt) throw notFound("Workspace not found");

  const settings = workspaceSettingsSchema.parse(workspace.settings ?? {});
  if (!settings.membership.allowJoinRequests)
    throw forbidden("This workspace does not accept join requests");

  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: { status: true },
  });
  if (member?.status === "ACTIVE") throw conflict("You are already a member");

  const pending = await prisma.workspaceJoinRequest.findFirst({
    where: { workspaceId, userId, status: "PENDING" },
    select: { id: true },
  });
  if (pending) throw conflict("You already have a pending request");

  // Notify everyone who can review membership requests.
  const reviewers = await prisma.workspaceMember.findMany({
    where: { workspaceId, status: "ACTIVE" },
    include: { customRole: { select: { permissions: true } } },
  });
  const targets = reviewers
    .filter((m) =>
      resolveCapabilities(m.builtinRole as BuiltinRole, m.customRole?.permissions).has(
        "membership.review",
      ),
    )
    .map((m) => m.userId);

  return prisma.$transaction(async (tx) => {
    const request = await tx.workspaceJoinRequest.create({
      data: { workspaceId, userId, message: message ?? null },
      select: { id: true, status: true, createdAt: true },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "membership.requested",
      entityType: "join_request",
      entityId: request.id,
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "membership.requested",
      workspaceId,
      actorId: userId,
      targets: [...new Set([...targets, workspace.ownerId])],
      data: { requestId: request.id },
    });
    return request;
  });
}

export async function listJoinRequests(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "membership.review");

  const rows = await prisma.workspaceJoinRequest.findMany({
    where: { workspaceId, status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: { user: { select: MEMBER_USER_SELECT } },
  });
  return rows.map((r) => ({
    id: r.id,
    user: r.user,
    message: r.message,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function reviewJoinRequest(
  workspaceId: string,
  userId: string,
  requestId: string,
  action: "APPROVE" | "REJECT",
  role: AssignableRole,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "membership.review");

  return prisma.$transaction(async (tx) => {
    const request = await tx.workspaceJoinRequest.findFirst({
      where: { id: requestId, workspaceId },
    });
    if (!request) throw notFound("Request not found");
    if (request.status !== "PENDING") throw conflict("Request is no longer pending");

    if (action === "APPROVE") {
      await tx.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId, userId: request.userId } },
        create: { workspaceId, userId: request.userId, builtinRole: role, status: "ACTIVE" },
        update: { status: "ACTIVE", builtinRole: role, customRoleId: null, joinedAt: new Date() },
      });
    }

    const updated = await tx.workspaceJoinRequest.update({
      where: { id: requestId },
      data: {
        status: action === "APPROVE" ? "ACCEPTED" : "REJECTED",
        reviewedById: userId,
        reviewedAt: new Date(),
        assignedRole: action === "APPROVE" ? role : null,
      },
      select: { id: true, status: true },
    });

    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: action === "APPROVE" ? "membership.approved" : "membership.rejected",
      entityType: "join_request",
      entityId: requestId,
      payload: { requesterId: request.userId, role: action === "APPROVE" ? role : null },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: action === "APPROVE" ? "membership.approved" : "membership.rejected",
      workspaceId,
      actorId: userId,
      targets: [request.userId],
      data: { role: action === "APPROVE" ? role : null },
    });
    return updated;
  });
}

export async function changeMemberRole(
  workspaceId: string,
  userId: string,
  memberId: string,
  input: { role?: AssignableRole; customRoleId?: string },
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "members.manage");

  const target = await prisma.workspaceMember.findFirst({
    where: { id: memberId, workspaceId, status: "ACTIVE" },
  });
  if (!target) throw notFound("Member not found");
  if (target.builtinRole === "OWNER") throw forbidden("Ownership can only change via transfer");

  if (input.customRoleId) {
    const role = await prisma.workspaceCustomRole.findFirst({
      where: { id: input.customRoleId, workspaceId },
    });
    if (!role) throw notFound("Custom role not found");
  }

  await prisma.$transaction(async (tx) => {
    await tx.workspaceMember.update({
      where: { id: memberId },
      data: input.role
        ? { builtinRole: input.role, customRoleId: null }
        : { customRoleId: input.customRoleId! },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "member.role_changed",
      entityType: "member",
      entityId: memberId,
      payload: { role: input.role ?? null, customRoleId: input.customRoleId ?? null },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "member.role_changed",
      workspaceId,
      actorId: userId,
      targets: [target.userId],
      data: { role: input.role ?? null },
    });
  });
  return { id: memberId, role: input.role ?? null, customRoleId: input.customRoleId ?? null };
}

export async function removeMember(workspaceId: string, userId: string, memberId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "members.manage");

  const target = await prisma.workspaceMember.findFirst({
    where: { id: memberId, workspaceId, status: "ACTIVE" },
  });
  if (!target) throw notFound("Member not found");
  if (target.builtinRole === "OWNER") throw forbidden("The owner cannot be removed");

  // Soft removal keeps contribution history intact (PRD rule 14).
  await prisma.$transaction(async (tx) => {
    await tx.workspaceMember.update({ where: { id: memberId }, data: { status: "REMOVED" } });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "member.removed",
      entityType: "member",
      entityId: memberId,
      payload: { removedUserId: target.userId },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "member.removed",
      workspaceId,
      actorId: userId,
      targets: [target.userId],
    });
  });
  return { id: memberId, status: "REMOVED" as const };
}

/** Explicit, transactional ownership transfer (PRD §21 — never implicit). */
export async function transferOwnership(
  workspaceId: string,
  userId: string,
  newOwnerUserId: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  if (!ctx.isOwner) throw forbidden("Only the current owner can transfer ownership");
  if (newOwnerUserId === userId) throw conflict("You are already the owner");

  const target = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: newOwnerUserId } },
    select: { id: true, status: true },
  });
  if (!target || target.status !== "ACTIVE") throw conflict("New owner must be an active member");

  await prisma.$transaction(async (tx) => {
    await tx.collaborationWorkspace.update({
      where: { id: workspaceId },
      data: { ownerId: newOwnerUserId },
    });
    await tx.workspaceMember.update({
      where: { id: target.id },
      data: { builtinRole: "OWNER", customRoleId: null },
    });
    await tx.workspaceMember.update({
      where: { id: ctx.member.id },
      data: { builtinRole: "CO_AUTHOR", customRoleId: null },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "ownership.transferred",
      entityType: "workspace",
      entityId: workspaceId,
      payload: { newOwnerUserId },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "ownership.transferred",
      workspaceId,
      actorId: userId,
      targets: [newOwnerUserId],
    });
  });
  return { workspaceId, ownerId: newOwnerUserId };
}

export async function leaveWorkspace(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  if (ctx.isOwner) throw conflict("Transfer ownership before leaving the workspace");

  await prisma.$transaction(async (tx) => {
    await tx.workspaceMember.update({ where: { id: ctx.member.id }, data: { status: "LEFT" } });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "member.left",
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "member.left",
      workspaceId,
      actorId: userId,
      targets: [ctx.workspace.ownerId],
    });
  });
  return { workspaceId, status: "LEFT" as const };
}

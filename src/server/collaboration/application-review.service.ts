import type { ApplicationDecision, ApplicationStatus } from "@prisma/client";
import type { z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { badRequest, conflict, forbidden, notFound } from "@/server/core/errors";
import {
  APPLICATION_TERMINAL_STATUSES,
  resolveCapabilities,
  type ApplicationStatusValue,
  type BuiltinRole,
} from "@/config/collaboration";
import {
  getWorkspaceContext,
  MEMBER_USER_SELECT,
  membersWithCapability,
  recordActivity,
  requireCapability,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import type {
  createApplicationNoteSchema,
  submitApplicationReviewSchema,
} from "./collaboration-application-review.schemas";

const TERMINAL = APPLICATION_TERMINAL_STATUSES as unknown as ApplicationStatus[];

export interface ApplicationDecisionStats {
  approvals: number;
  requiredApprovals: number;
  ownerApprovalRequired: boolean;
  ownerApproved: boolean;
  rejected: boolean;
  changesRequested: boolean;
  satisfied: boolean;
}

/** Pure decision aggregation — shared by the review service and the inbox. */
export function computeDecisionStats(
  reviews: Array<{ reviewerId: string; decision: ApplicationDecision }>,
  ownerUserId: string,
  policy: { requiredApprovals: number; ownerApprovalRequired: boolean },
): ApplicationDecisionStats {
  const approvals = reviews.filter((review) => review.decision === "APPROVED");
  const ownerApproved = approvals.some((review) => review.reviewerId === ownerUserId);
  const rejected = reviews.some((review) => review.decision === "REJECTED");
  const changesRequested = reviews.some((review) => review.decision === "CHANGES_REQUESTED");
  const satisfied =
    !rejected &&
    !changesRequested &&
    approvals.length >= policy.requiredApprovals &&
    (!policy.ownerApprovalRequired || ownerApproved);

  return {
    approvals: approvals.length,
    requiredApprovals: policy.requiredApprovals,
    ownerApprovalRequired: policy.ownerApprovalRequired,
    ownerApproved,
    rejected,
    changesRequested,
    satisfied,
  };
}

/** Latest proposal version — the only version whose decisions count. */
export async function latestProposalVersion(applicationId: string): Promise<number> {
  const aggregate = await prisma.contributionProposal.aggregate({
    where: { applicationId },
    _max: { version: true },
  });
  return aggregate._max.version ?? 1;
}

async function requireApplication(workspaceId: string, applicationId: string) {
  const row = await prisma.collaborationApplication.findFirst({
    where: { id: applicationId, workspaceId },
    include: {
      applicant: { select: MEMBER_USER_SELECT },
      role: {
        select: {
          id: true,
          title: true,
          grantedRole: true,
          customRoleId: true,
          chapterId: true,
          slots: true,
          filledCount: true,
          isOpen: true,
        },
      },
      opportunity: { select: { id: true, title: true, maxContributors: true, status: true } },
    },
  });
  if (!row) throw notFound("Application not found");
  return row;
}

function assertReviewable(
  status: ApplicationStatus,
  applicantId: string,
  reviewerId: string,
): void {
  // PRD §15: an applicant can never review their own application.
  if (applicantId === reviewerId) throw forbidden("You cannot review your own application");
  if (TERMINAL.includes(status)) throw conflict("This application is already closed");
  if (status === "DRAFT") throw conflict("This application has not been submitted yet");
}

function nextStatus(stats: ApplicationDecisionStats, shortlisted: boolean): ApplicationStatus {
  if (stats.rejected) return "REJECTED";
  if (stats.changesRequested) return "CHANGES_REQUESTED";
  if (shortlisted) return "SHORTLISTED";
  return "UNDER_REVIEW";
}

// ----------------------------- Review -----------------------------

export async function reviewApplication(
  workspaceId: string,
  userId: string,
  applicationId: string,
  input: z.infer<typeof submitApplicationReviewSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "application.review");
  const application = await requireApplication(workspaceId, applicationId);
  assertReviewable(application.status, application.applicantId, userId);

  const version = await latestProposalVersion(applicationId);
  const policy = ctx.settings.applicationReview;
  const feedback = input.feedback?.trim() || null;

  const result = await prisma.$transaction(async (tx) => {
    await tx.applicationReview.upsert({
      where: {
        applicationId_reviewerId_proposalVersion: {
          applicationId,
          reviewerId: userId,
          proposalVersion: version,
        },
      },
      create: {
        applicationId,
        reviewerId: userId,
        proposalVersion: version,
        decision: input.decision as ApplicationDecision,
        note: input.note?.trim() || null,
      },
      update: {
        decision: input.decision as ApplicationDecision,
        note: input.note?.trim() || null,
      },
    });

    const reviews = await tx.applicationReview.findMany({
      where: { applicationId, proposalVersion: version },
      select: { reviewerId: true, decision: true },
    });
    const stats = computeDecisionStats(reviews, ctx.workspace.ownerId, policy);
    const shortlisted = reviews.some((review) => review.decision === "SHORTLISTED");
    const status = nextStatus(stats, shortlisted);
    const rejected = status === "REJECTED";

    const updated = await tx.collaborationApplication.update({
      where: { id: applicationId },
      data: {
        status,
        lastActivityAt: new Date(),
        // Public feedback is the ONLY reviewer text the applicant can read.
        ...(feedback ? { decisionNote: feedback } : {}),
        // A rejection is terminal: release the active-application slot so the
        // applicant may apply again later, and record who decided.
        ...(rejected ? { activeKey: null, decidedAt: new Date(), decidedById: userId } : {}),
      },
      select: { id: true, status: true },
    });

    await tx.applicationEvent.create({
      data: {
        applicationId,
        actorId: userId,
        type: `review.${input.decision.toLowerCase()}`,
        payload: { version, decision: input.decision, hasFeedback: feedback !== null },
      },
    });

    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "application.reviewed",
      entityType: "application",
      entityId: applicationId,
      payload: { decision: input.decision, version },
    });

    await queueCollaborationEvent(tx, activity.id, {
      event: "application.reviewed",
      workspaceId,
      actorId: userId,
      targets: [application.applicantId],
      data: { applicationId, audience: "applicant", decision: input.decision },
    });

    return { ...updated, stats };
  });

  return result;
}

// ----------------------------- Acceptance -----------------------------

export interface AcceptanceResult {
  applicationId: string;
  status: ApplicationStatusValue;
  workspaceId: string;
  memberId: string;
  assignmentId: string | null;
  alreadyAccepted: boolean;
}

/**
 * Transactional, idempotent acceptance (PRD §6.5).
 * Requires application.review AND members.manage — the owner by default.
 * Grant both capabilities to a custom role to delegate acceptance.
 */
export async function acceptApplication(
  workspaceId: string,
  userId: string,
  applicationId: string,
): Promise<AcceptanceResult> {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "application.review");
  requireCapability(ctx, "members.manage");

  const application = await requireApplication(workspaceId, applicationId);

  // Idempotent retry: never create a second membership.
  if (application.status === "ACCEPTED" && application.resultingMemberId) {
    return {
      applicationId,
      status: "ACCEPTED",
      workspaceId,
      memberId: application.resultingMemberId,
      assignmentId: application.chapterAssignmentId ?? null,
      alreadyAccepted: true,
    };
  }
  if (TERMINAL.includes(application.status)) throw conflict("This application is already closed");
  if (application.status === "DRAFT") throw conflict("This application has not been submitted yet");

  const version = await latestProposalVersion(applicationId);
  const reviews = await prisma.applicationReview.findMany({
    where: { applicationId, proposalVersion: version },
    select: { reviewerId: true, decision: true },
  });
  const stats = computeDecisionStats(
    reviews,
    ctx.workspace.ownerId,
    ctx.settings.applicationReview,
  );
  if (!stats.satisfied) {
    throw forbidden(
      `Acceptance needs ${stats.requiredApprovals} approval(s)` +
        (stats.ownerApprovalRequired ? " including the owner" : "") +
        " with no outstanding rejection or change request.",
    );
  }

  // Capacity is validated at acceptance time, not at submission time.
  const maxContributors = application.opportunity.maxContributors;
  if (maxContributors !== null) {
    const activeMembers = await prisma.workspaceMember.count({
      where: { workspaceId, status: "ACTIVE" },
    });
    if (activeMembers >= maxContributors) {
      throw conflict("This project has reached its contributor capacity");
    }
  }

  const role = application.role;
  if (role) {
    if (!role.isOpen) throw conflict("This role is no longer open");
    if (role.slots - role.filledCount <= 0) throw conflict("This role has no open spots left");
  }

  const notifyTargets = await membersWithCapability(workspaceId, "application.review");

  const outcome = await prisma.$transaction(async (tx) => {
    // A member who joined by invitation may already be active. Re-accepting
    // must not consume a second role spot.
    const existingMember = await tx.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: application.applicantId } },
      select: { id: true, status: true },
    });
    const wasActive = existingMember?.status === "ACTIVE";

    const member = await tx.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId, userId: application.applicantId } },
      create: {
        workspaceId,
        userId: application.applicantId,
        builtinRole: role?.grantedRole ?? "WRITER",
        customRoleId: role?.customRoleId ?? null,
        status: "ACTIVE",
      },
      update: {
        status: "ACTIVE",
        builtinRole: role?.grantedRole ?? "WRITER",
        customRoleId: role?.customRoleId ?? null,
        joinedAt: new Date(),
      },
      select: { id: true },
    });

    let assignmentId: string | null = null;
    if (role?.chapterId) {
      const existing = await tx.chapterAssignment.findFirst({
        where: {
          workspaceId,
          chapterId: role.chapterId,
          assigneeId: application.applicantId,
          status: { notIn: ["COMPLETED", "CANCELLED"] },
        },
        select: { id: true },
      });
      if (existing) {
        assignmentId = existing.id;
      } else {
        const assignment = await tx.chapterAssignment.create({
          data: {
            workspaceId,
            chapterId: role.chapterId,
            assigneeId: application.applicantId,
            assignerId: userId,
            title: application.proposedChapterTitle?.trim() || role.title,
            description: application.proposedContribution,
            status: "PENDING",
            priority: "NORMAL",
          },
          select: { id: true },
        });
        assignmentId = assignment.id;
      }
    }

    if (role && !wasActive) {
      await tx.opportunityRole.update({
        where: { id: role.id },
        data: { filledCount: { increment: 1 } },
      });
    }

    await tx.collaborationApplication.update({
      where: { id: applicationId },
      data: {
        status: "ACCEPTED",
        activeKey: null,
        decidedAt: new Date(),
        decidedById: userId,
        resultingMemberId: member.id,
        chapterAssignmentId: assignmentId,
        lastActivityAt: new Date(),
      },
    });

    await tx.applicationEvent.create({
      data: {
        applicationId,
        actorId: userId,
        type: "accepted",
        payload: {
          memberId: member.id,
          assignmentId,
          role: role?.grantedRole ?? "WRITER",
          reactivated: wasActive,
        },
      },
    });

    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "application.accepted",
      entityType: "application",
      entityId: applicationId,
      payload: { applicantId: application.applicantId, memberId: member.id, assignmentId },
    });

    await queueCollaborationEvent(tx, activity.id, {
      event: "application.accepted",
      workspaceId,
      actorId: userId,
      targets: [application.applicantId],
      data: { applicationId, audience: "applicant" },
    });
    await queueCollaborationEvent(
      tx,
      activity.id,
      {
        event: "application.contributor_joined",
        workspaceId,
        actorId: userId,
        targets: [...new Set([...notifyTargets, ctx.workspace.ownerId])],
        data: { applicationId, audience: "workspace" },
      },
      { idempotencyKey: `collab:app-joined:${activity.id}` },
    );

    return { memberId: member.id, assignmentId };
  });

  return {
    applicationId,
    status: "ACCEPTED",
    workspaceId,
    memberId: outcome.memberId,
    assignmentId: outcome.assignmentId,
    alreadyAccepted: false,
  };
}

// ----------------------------- Internal notes -----------------------------

export async function listApplicationNotes(
  workspaceId: string,
  userId: string,
  applicationId: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "application.review");
  await requireApplication(workspaceId, applicationId);

  const rows = await prisma.applicationNote.findMany({
    where: { applicationId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    include: { author: { select: MEMBER_USER_SELECT } },
  });
  return rows.map((row) => ({
    id: row.id,
    author: row.author,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function addApplicationNote(
  workspaceId: string,
  userId: string,
  applicationId: string,
  input: z.infer<typeof createApplicationNoteSchema>,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "application.review");
  await requireApplication(workspaceId, applicationId);

  const row = await prisma.applicationNote.create({
    data: { applicationId, authorId: userId, body: input.body.trim() },
    include: { author: { select: MEMBER_USER_SELECT } },
  });
  return {
    id: row.id,
    author: row.author,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function deleteApplicationNote(
  workspaceId: string,
  userId: string,
  applicationId: string,
  noteId: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "application.review");
  const note = await prisma.applicationNote.findFirst({
    where: { id: noteId, applicationId, application: { workspaceId }, deletedAt: null },
    select: { id: true, authorId: true },
  });
  if (!note) throw notFound("Note not found");
  if (note.authorId !== userId && !ctx.capabilities.has("members.manage")) {
    throw forbidden("Only the author or the owner can delete this note");
  }
  await prisma.applicationNote.update({
    where: { id: noteId },
    data: { deletedAt: new Date() },
  });
  return { id: noteId, deleted: true as const };
}

// ----------------------------- Reviewer assignment -----------------------------

export async function listApplicationReviewers(
  workspaceId: string,
  userId: string,
  applicationId: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "application.review");
  await requireApplication(workspaceId, applicationId);

  const rows = await prisma.applicationReviewerAssignment.findMany({
    where: { applicationId },
    orderBy: { createdAt: "asc" },
    include: {
      user: { select: MEMBER_USER_SELECT },
      assignedBy: { select: MEMBER_USER_SELECT },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    user: row.user,
    assignedBy: row.assignedBy,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function assignApplicationReviewer(
  workspaceId: string,
  userId: string,
  applicationId: string,
  targetUserId: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "application.review");
  const application = await requireApplication(workspaceId, applicationId);
  if (TERMINAL.includes(application.status)) {
    throw conflict("This application is already closed");
  }
  if (targetUserId === application.applicantId) {
    throw badRequest("The applicant cannot review their own application");
  }

  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    include: { customRole: { select: { permissions: true } } },
  });
  if (!member || member.status !== "ACTIVE") throw badRequest("Reviewer must be an active member");
  const caps = resolveCapabilities(
    member.builtinRole as BuiltinRole,
    member.customRole?.permissions,
  );
  if (!caps.has("application.review")) {
    throw badRequest("This member does not have application review authority");
  }

  const row = await prisma.$transaction(async (tx) => {
    const assignment = await tx.applicationReviewerAssignment.upsert({
      where: { applicationId_userId: { applicationId, userId: targetUserId } },
      create: { applicationId, userId: targetUserId, assignedById: userId },
      update: {},
      include: {
        user: { select: MEMBER_USER_SELECT },
        assignedBy: { select: MEMBER_USER_SELECT },
      },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "application.reviewer_assigned",
      entityType: "application",
      entityId: applicationId,
      payload: { userId: targetUserId },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "application.reviewer_assigned",
      workspaceId,
      actorId: userId,
      targets: [targetUserId],
      data: { applicationId, audience: "workspace" },
    });
    return assignment;
  });

  return {
    id: row.id,
    user: row.user,
    assignedBy: row.assignedBy,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function unassignApplicationReviewer(
  workspaceId: string,
  userId: string,
  applicationId: string,
  targetUserId: string,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "application.review");
  await requireApplication(workspaceId, applicationId);

  const result = await prisma.applicationReviewerAssignment.deleteMany({
    where: { applicationId, userId: targetUserId },
  });
  if (result.count === 0) throw notFound("Reviewer assignment not found");
  return { userId: targetUserId, removed: true as const };
}

/** Reviewer-eligible members, used by the assignment picker. */
export async function listEligibleReviewers(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "application.review");

  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId, status: "ACTIVE" },
    include: {
      user: { select: MEMBER_USER_SELECT },
      customRole: { select: { permissions: true } },
    },
  });
  return members
    .filter((member) =>
      resolveCapabilities(member.builtinRole as BuiltinRole, member.customRole?.permissions).has(
        "application.review",
      ),
    )
    .map((member) => ({ ...member.user, builtinRole: member.builtinRole }));
}

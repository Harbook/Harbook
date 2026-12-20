import type { ApplicationStatus, Prisma } from "@prisma/client";
import type { z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { badRequest, conflict, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { processDocument } from "@/server/editor/document.service";
import type { PaginationQuery } from "@/types/api.types";
import {
  APPLICATION_EDITABLE_STATUSES,
  APPLICATION_TERMINAL_STATUSES,
  MAX_APPLICATION_ATTACHMENTS,
} from "@/config/collaboration";
import { MEMBER_USER_SELECT, membersWithCapability, recordActivity } from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import type {
  addProposalSchema,
  createApplicationSchema,
  updateApplicationSchema,
} from "./collaboration-application.schemas";
import { queueApplicationDeadlineReminder } from "./collaboration-discovery.service";
const APPLICATION_INCLUDE = {
  applicant: { select: MEMBER_USER_SELECT },
  role: { select: { id: true, title: true, grantedRole: true, chapterId: true } },
  opportunity: {
    select: {
      id: true,
      title: true,
      summary: true,
      status: true,
      deadline: true,
      acceptingApplications: true,
      isPublic: true,
      workspace: {
        select: {
          id: true,
          targetType: true,
          ownerId: true,
          archivedAt: true,
          owner: { select: MEMBER_USER_SELECT },
          book: { select: { id: true, title: true, slug: true, coverImageUrl: true } },
          article: { select: { id: true, title: true, slug: true, coverImageUrl: true } },
        },
      },
    },
  },
  proposals: {
    orderBy: { version: "desc" as const },
    select: {
      id: true,
      version: true,
      title: true,
      wordCount: true,
      outline: true,
      note: true,
      createdAt: true,
    },
  },
  attachments: {
    include: {
      asset: { select: { id: true, url: true, mimeType: true, sizeBytes: true, kind: true } },
    },
  },
  _count: { select: { proposals: true, attachments: true } },
} satisfies Prisma.CollaborationApplicationInclude;

type ApplicationRow = Prisma.CollaborationApplicationGetPayload<{
  include: typeof APPLICATION_INCLUDE;
}>;

function mapApplication(row: ApplicationRow) {
  const workspace = row.opportunity.workspace;
  const content = workspace.book ?? workspace.article;
  return {
    id: row.id,
    status: row.status,
    message: row.message,
    proposedContribution: row.proposedContribution,
    experience: row.experience,
    proposedChapterTitle: row.proposedChapterTitle,
    references: Array.isArray(row.references) ? row.references : [],
    role: row.role,
    applicant: row.applicant,
    opportunity: {
      id: row.opportunity.id,
      title: row.opportunity.title,
      summary: row.opportunity.summary,
      status: row.opportunity.status,
      deadline: row.opportunity.deadline?.toISOString() ?? null,
      acceptingApplications: row.opportunity.acceptingApplications,
    },
    workspace: {
      id: workspace.id,
      targetType: workspace.targetType,
      ownerId: workspace.ownerId,
      owner: workspace.owner,
      project: content
        ? {
            id: content.id,
            title: content.title,
            slug: content.slug,
            coverImageUrl: content.coverImageUrl,
          }
        : null,
    },
    proposals: row.proposals.map((proposal) => ({
      id: proposal.id,
      version: proposal.version,
      title: proposal.title,
      wordCount: proposal.wordCount,
      outline: proposal.outline,
      note: proposal.note,
      createdAt: proposal.createdAt.toISOString(),
    })),
    attachments: row.attachments.map((attachment) => ({
      id: attachment.id,
      assetId: attachment.asset.id,
      label: attachment.label,
      url: attachment.asset.url,
      mimeType: attachment.asset.mimeType,
      sizeBytes: attachment.asset.sizeBytes,
    })),
    counts: { proposals: row._count.proposals, attachments: row._count.attachments },
    submittedAt: row.submittedAt?.toISOString() ?? null,
    lastActivityAt: row.lastActivityAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Availability + eligibility gate, re-checked on create AND on submit. */
async function assertEligible(opportunityId: string, userId: string, roleId?: string | null) {
  const opportunity = await prisma.collaborationOpportunity.findUnique({
    where: { id: opportunityId },
    include: {
      workspace: { select: { id: true, ownerId: true, archivedAt: true } },
      roles: { where: { isOpen: true }, select: { id: true, slots: true, filledCount: true } },
    },
  });
  if (!opportunity || opportunity.workspace.archivedAt) throw notFound("Opportunity not found");
  if (
    opportunity.status !== "OPEN" ||
    !opportunity.isPublic ||
    !opportunity.acceptingApplications
  ) {
    throw badRequest("This project is not accepting applications right now");
  }
  if (opportunity.deadline && opportunity.deadline.getTime() < Date.now()) {
    throw badRequest("The application deadline has passed");
  }
  if (opportunity.workspace.ownerId === userId) {
    throw badRequest("You already own this project");
  }
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId: opportunity.workspace.id, userId } },
    select: { status: true },
  });
  if (member?.status === "ACTIVE") throw conflict("You are already a contributor on this project");

  if (roleId) {
    const role = opportunity.roles.find((item) => item.id === roleId);
    if (!role) throw badRequest("This role is not open for applications");
    if (role.slots - role.filledCount <= 0) throw conflict("This role has no open spots left");
  }
  return opportunity;
}

async function requireOwnApplication(userId: string, applicationId: string) {
  const row = await prisma.collaborationApplication.findFirst({
    where: { id: applicationId, applicantId: userId },
    include: APPLICATION_INCLUDE,
  });
  if (!row) throw notFound("Application not found");
  return row;
}

function assertEditable(status: ApplicationStatus): void {
  if (!APPLICATION_EDITABLE_STATUSES.includes(status as never)) {
    throw conflict("This application can no longer be edited");
  }
}

export async function listMyApplications(
  userId: string,
  query: PaginationQuery & { status?: string },
) {
  const { page, pageSize, skip, take } = getPagination(query);
  const where: Prisma.CollaborationApplicationWhereInput = {
    applicantId: userId,
    ...(query.status ? { status: query.status as ApplicationStatus } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.collaborationApplication.findMany({
      where,
      skip,
      take,
      orderBy: { lastActivityAt: "desc" },
      include: APPLICATION_INCLUDE,
    }),
    prisma.collaborationApplication.count({ where }),
  ]);
  return paginatedResult(rows.map(mapApplication), total, page, pageSize);
}

export async function getMyApplication(userId: string, applicationId: string) {
  const row = await requireOwnApplication(userId, applicationId);
  const latest = row.proposals[0]
    ? await prisma.contributionProposal.findUnique({
        where: { id: row.proposals[0].id },
        select: {
          id: true,
          version: true,
          title: true,
          content: true,
          contentText: true,
          outline: true,
        },
      })
    : null;
  const events = await prisma.applicationEvent.findMany({
    where: { applicationId },
    orderBy: { createdAt: "asc" },
    select: { id: true, type: true, payload: true, createdAt: true },
  });

  return {
    ...mapApplication(row),
    latestProposal: latest
      ? {
          id: latest.id,
          version: latest.version,
          title: latest.title,
          content: latest.content,
          contentText: latest.contentText,
          outline: latest.outline,
        }
      : null,
    // Internal reviewer notes arrive in F3; applicants only ever see public events.
    timeline: events.map((event) => ({
      id: event.id,
      type: event.type,
      payload: event.payload,
      createdAt: event.createdAt.toISOString(),
    })),
    canEdit: APPLICATION_EDITABLE_STATUSES.includes(row.status as never),
    canSubmit: row.status === "DRAFT",
    canWithdraw: !APPLICATION_TERMINAL_STATUSES.includes(row.status as never),
    canResubmit: row.status === "CHANGES_REQUESTED",
  };
}

export async function createApplication(
  userId: string,
  input: z.infer<typeof createApplicationSchema>,
) {
  const opportunity = await assertEligible(input.opportunityId, userId, input.roleId);

  const duplicate = await prisma.collaborationApplication.findFirst({
    where: { opportunityId: input.opportunityId, applicantId: userId, activeKey: "OPEN" },
    select: { id: true },
  });
  if (duplicate) throw conflict("You already have an active application for this project");

  const processed = input.proposal ? processDocument(input.proposal.content) : null;
  if (input.submit && (!processed || processed.wordCount === 0)) {
    throw badRequest("Add your contribution proposal before submitting", { field: "proposal" });
  }

  const reviewers = await membersWithCapability(opportunity.workspace.id, "application.review");

  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.collaborationApplication.create({
      data: {
        opportunityId: input.opportunityId,
        workspaceId: opportunity.workspace.id,
        applicantId: userId,
        roleId: input.roleId ?? null,
        status: input.submit ? "SUBMITTED" : "DRAFT",
        activeKey: "OPEN",
        message: input.message.trim(),
        proposedContribution: input.proposedContribution.trim(),
        experience: input.experience?.trim() || null,
        proposedChapterTitle: input.proposedChapterTitle?.trim() || null,
        references: input.references as unknown as Prisma.InputJsonValue,
        submittedAt: input.submit ? new Date() : null,
        lastActivityAt: new Date(),
        ...(processed && input.proposal
          ? {
              proposals: {
                create: {
                  version: 1,
                  title: input.proposal.title,
                  content: processed.content as unknown as Prisma.InputJsonValue,
                  contentText: processed.contentText,
                  wordCount: processed.wordCount,
                  outline: input.proposal.outline?.trim() || null,
                  note: input.proposal.note ?? null,
                  createdById: userId,
                },
              },
            }
          : {}),
      },
      include: APPLICATION_INCLUDE,
    });

    await tx.applicationEvent.create({
      data: { applicationId: created.id, actorId: userId, type: "created" },
    });

    if (input.submit) {
      await tx.applicationEvent.create({
        data: {
          applicationId: created.id,
          actorId: userId,
          type: "submitted",
          payload: { version: 1 },
        },
      });
      const activity = await recordActivity(tx, {
        workspaceId: opportunity.workspace.id,
        actorId: userId,
        type: "application.submitted",
        entityType: "application",
        entityId: created.id,
        payload: { opportunityId: input.opportunityId, roleId: input.roleId ?? null },
      });
      await queueCollaborationEvent(tx, activity.id, {
        event: "application.submitted",
        workspaceId: opportunity.workspace.id,
        actorId: userId,
        targets: [...new Set([...reviewers, opportunity.workspace.ownerId])],
        data: { applicationId: created.id, opportunityId: input.opportunityId },
      });
    }
    return created;
  });

  return mapApplication(row);
}

export async function updateApplication(
  userId: string,
  applicationId: string,
  input: z.infer<typeof updateApplicationSchema>,
) {
  const existing = await requireOwnApplication(userId, applicationId);
  assertEditable(existing.status);
  if (input.roleId) await assertEligible(existing.opportunityId, userId, input.roleId);

  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.collaborationApplication.update({
      where: { id: applicationId },
      data: {
        ...(input.roleId !== undefined ? { roleId: input.roleId } : {}),
        ...(input.message !== undefined ? { message: input.message.trim() } : {}),
        ...(input.proposedContribution !== undefined
          ? { proposedContribution: input.proposedContribution.trim() }
          : {}),
        ...(input.experience !== undefined ? { experience: input.experience?.trim() || null } : {}),
        ...(input.proposedChapterTitle !== undefined
          ? { proposedChapterTitle: input.proposedChapterTitle?.trim() || null }
          : {}),
        ...(input.references !== undefined
          ? { references: input.references as unknown as Prisma.InputJsonValue }
          : {}),
        lastActivityAt: new Date(),
      },
      include: APPLICATION_INCLUDE,
    });
    await tx.applicationEvent.create({
      data: { applicationId, actorId: userId, type: "updated" },
    });
    return updated;
  });
  return mapApplication(row);
}

export async function submitApplication(userId: string, applicationId: string) {
  const existing = await requireOwnApplication(userId, applicationId);
  if (existing.status !== "DRAFT") throw conflict("Only a draft can be submitted");
  await assertEligible(existing.opportunityId, userId, existing.roleId);

  const proposal = await prisma.contributionProposal.findFirst({
    where: { applicationId },
    orderBy: { version: "desc" },
    select: { version: true, wordCount: true },
  });
  if (!proposal || proposal.wordCount === 0) {
    throw badRequest("Add your contribution proposal before submitting", { field: "proposal" });
  }

  const reviewers = await membersWithCapability(existing.workspaceId, "application.review");
  const opportunityDeadline = await prisma.collaborationOpportunity.findUnique({
    where: { id: existing.opportunityId },
    select: { deadline: true },
  });

  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.collaborationApplication.update({
      where: { id: applicationId },
      data: { status: "SUBMITTED", submittedAt: new Date(), lastActivityAt: new Date() },
      include: APPLICATION_INCLUDE,
    });
    await tx.applicationEvent.create({
      data: {
        applicationId,
        actorId: userId,
        type: "submitted",
        payload: { version: proposal.version },
      },
    });
    const activity = await recordActivity(tx, {
      workspaceId: existing.workspaceId,
      actorId: userId,
      type: "application.submitted",
      entityType: "application",
      entityId: applicationId,
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "application.submitted",
      workspaceId: existing.workspaceId,
      actorId: userId,
      targets: [...new Set([...reviewers, existing.opportunity.workspace.ownerId])],
      data: { applicationId, opportunityId: existing.opportunityId },
    });
    if (opportunityDeadline?.deadline) {
      await queueApplicationDeadlineReminder(tx, activity.id, {
        workspaceId: existing.workspaceId,
        actorId: userId,
        opportunityId: existing.opportunityId,
        deadline: opportunityDeadline.deadline,
        targets: [userId],
      });
    }
    return updated;
  });
  return mapApplication(row);
}

/** New immutable version. A CHANGES_REQUESTED application returns to SUBMITTED. */
export async function addProposalVersion(
  userId: string,
  applicationId: string,
  input: z.infer<typeof addProposalSchema>,
) {
  const existing = await requireOwnApplication(userId, applicationId);
  assertEditable(existing.status);
  const processed = processDocument(input.content);
  if (processed.wordCount === 0)
    throw badRequest("The proposal cannot be empty", { field: "content" });

  const resubmitting = existing.status === "CHANGES_REQUESTED";
  const reviewers = resubmitting
    ? await membersWithCapability(existing.workspaceId, "application.review")
    : [];

  const created = await prisma.$transaction(async (tx) => {
    const aggregate = await tx.contributionProposal.aggregate({
      where: { applicationId },
      _max: { version: true },
    });
    const version = (aggregate._max.version ?? 0) + 1;
    const proposal = await tx.contributionProposal.create({
      data: {
        applicationId,
        version,
        title: input.title,
        content: processed.content as unknown as Prisma.InputJsonValue,
        contentText: processed.contentText,
        wordCount: processed.wordCount,
        outline: input.outline?.trim() || null,
        note: input.note ?? null,
        createdById: userId,
      },
      select: { id: true, version: true, wordCount: true, createdAt: true },
    });
    await tx.collaborationApplication.update({
      where: { id: applicationId },
      data: {
        lastActivityAt: new Date(),
        ...(resubmitting ? { status: "SUBMITTED", submittedAt: new Date() } : {}),
      },
    });
    await tx.applicationEvent.create({
      data: {
        applicationId,
        actorId: userId,
        type: resubmitting ? "resubmitted" : "proposal_added",
        payload: { version },
      },
    });
    if (resubmitting) {
      const activity = await recordActivity(tx, {
        workspaceId: existing.workspaceId,
        actorId: userId,
        type: "application.resubmitted",
        entityType: "application",
        entityId: applicationId,
        payload: { version },
      });
      await queueCollaborationEvent(tx, activity.id, {
        event: "application.resubmitted",
        workspaceId: existing.workspaceId,
        actorId: userId,
        targets: [...new Set([...reviewers, existing.opportunity.workspace.ownerId])],
        data: { applicationId, version },
      });
    }
    return proposal;
  });

  return {
    id: created.id,
    version: created.version,
    wordCount: created.wordCount,
    createdAt: created.createdAt.toISOString(),
    resubmitted: resubmitting,
  };
}

export async function withdrawApplication(userId: string, applicationId: string) {
  const existing = await requireOwnApplication(userId, applicationId);
  if (APPLICATION_TERMINAL_STATUSES.includes(existing.status as never)) {
    throw conflict("This application is already closed");
  }
  const reviewers = await membersWithCapability(existing.workspaceId, "application.review");

  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.collaborationApplication.update({
      where: { id: applicationId },
      data: {
        status: "WITHDRAWN",
        activeKey: null,
        decidedAt: new Date(),
        lastActivityAt: new Date(),
      },
      include: APPLICATION_INCLUDE,
    });
    await tx.applicationEvent.create({
      data: { applicationId, actorId: userId, type: "withdrawn" },
    });
    const activity = await recordActivity(tx, {
      workspaceId: existing.workspaceId,
      actorId: userId,
      type: "application.withdrawn",
      entityType: "application",
      entityId: applicationId,
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "application.withdrawn",
      workspaceId: existing.workspaceId,
      actorId: userId,
      targets: [...new Set([...reviewers, existing.opportunity.workspace.ownerId])],
      data: { applicationId },
    });
    return updated;
  });
  return mapApplication(row);
}

// ----------------------------- Attachments -----------------------------

export async function attachAsset(
  userId: string,
  applicationId: string,
  assetId: string,
  label?: string,
) {
  const existing = await requireOwnApplication(userId, applicationId);
  if (APPLICATION_TERMINAL_STATUSES.includes(existing.status as never)) {
    throw conflict("This application is closed");
  }
  if (existing._count.attachments >= MAX_APPLICATION_ATTACHMENTS) {
    throw badRequest(`At most ${MAX_APPLICATION_ATTACHMENTS} attachments are allowed`);
  }
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    select: { id: true, userId: true, url: true, mimeType: true, sizeBytes: true },
  });
  if (!asset) throw notFound("File not found");
  if (asset.userId !== userId) throw forbidden("You can only attach files you uploaded");

  const row = await prisma.$transaction(async (tx) => {
    const attachment = await tx.applicationAttachment.create({
      data: { applicationId, assetId, label: label?.trim() || null },
      include: { asset: { select: { id: true, url: true, mimeType: true, sizeBytes: true } } },
    });
    await tx.applicationEvent.create({
      data: { applicationId, actorId: userId, type: "attachment_added", payload: { assetId } },
    });
    await tx.collaborationApplication.update({
      where: { id: applicationId },
      data: { lastActivityAt: new Date() },
    });
    return attachment;
  });

  return {
    id: row.id,
    assetId: row.asset.id,
    label: row.label,
    url: row.asset.url,
    mimeType: row.asset.mimeType,
    sizeBytes: row.asset.sizeBytes,
  };
}

export async function detachAsset(userId: string, applicationId: string, attachmentId: string) {
  const existing = await requireOwnApplication(userId, applicationId);
  assertEditable(existing.status);
  const attachment = await prisma.applicationAttachment.findFirst({
    where: { id: attachmentId, applicationId },
    select: { id: true },
  });
  if (!attachment) throw notFound("Attachment not found");

  await prisma.$transaction(async (tx) => {
    await tx.applicationAttachment.delete({ where: { id: attachmentId } });
    await tx.applicationEvent.create({
      data: { applicationId, actorId: userId, type: "attachment_removed" },
    });
  });
  return { id: attachmentId, deleted: true as const };
}

export async function getProposalVersion(userId: string, applicationId: string, version: number) {
  const existing = await requireOwnApplication(userId, applicationId);
  const proposal = await prisma.contributionProposal.findUnique({
    where: { applicationId_version: { applicationId: existing.id, version } },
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
  });
  if (!proposal) throw notFound("Proposal version not found");
  return { ...proposal, createdAt: proposal.createdAt.toISOString() };
}

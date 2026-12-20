import type { AssignmentStatus } from "@prisma/client";
import type { z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { badRequest, conflict, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import type { PaginationQuery } from "@/types/api.types";
import {
  getWorkspaceContext,
  MEMBER_USER_SELECT,
  recordActivity,
  requireCapability,
  requireWorkspaceChapter,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import type {
  assignmentStatusSchema,
  createAssignmentSchema,
  updateAssignmentSchema,
} from "./collaboration-content.schemas";
import { recordContribution } from "./contribution.service";

type CreateInput = z.infer<typeof createAssignmentSchema>;
type UpdateInput = z.infer<typeof updateAssignmentSchema>;
type StatusInput = z.infer<typeof assignmentStatusSchema>;

const ASSIGNMENT_INCLUDE = {
  assignee: { select: MEMBER_USER_SELECT },
  assigner: { select: MEMBER_USER_SELECT },
  reviewer: { select: MEMBER_USER_SELECT },
  chapter: { select: { id: true, title: true, orderIndex: true } },
  workspace: {
    select: {
      id: true,
      targetType: true,
      archivedAt: true,
      book: { select: { id: true, title: true } },
      article: { select: { id: true, title: true } },
    },
  },
} as const;

const REMINDER_LEAD_MS = 24 * 60 * 60 * 1000;

/** Allowed lifecycle transitions — enforced server-side. */
const TRANSITIONS: Record<AssignmentStatus, AssignmentStatus[]> = {
  PENDING: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["CHANGES_REQUESTED", "COMPLETED", "CANCELLED"],
  CHANGES_REQUESTED: ["IN_PROGRESS", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

const CHAPTER_STATE: Partial<Record<AssignmentStatus, string>> = {
  IN_PROGRESS: "IN_PROGRESS",
  SUBMITTED: "SUBMITTED_FOR_REVIEW",
  CHANGES_REQUESTED: "CHANGES_REQUESTED",
  COMPLETED: "APPROVED",
};

function mapAssignment(row: {
  id: string;
  title: string;
  description: string | null;
  deliverables: string | null;
  instructions: string | null;
  deadline: Date | null;
  priority: string;
  status: string;
  submittedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  assignee: unknown;
  assigner: unknown;
  reviewer: unknown;
  chapter: unknown;
  workspace?: {
    id: string;
    targetType: string;
    book: { title: string } | null;
    article: { title: string } | null;
  };
}) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    deliverables: row.deliverables,
    instructions: row.instructions,
    deadline: row.deadline?.toISOString() ?? null,
    priority: row.priority,
    status: row.status,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    assignee: row.assignee,
    assigner: row.assigner,
    reviewer: row.reviewer,
    chapter: row.chapter,
    ...(row.workspace
      ? {
          workspace: {
            id: row.workspace.id,
            targetType: row.workspace.targetType,
            projectTitle: row.workspace.book?.title ?? row.workspace.article?.title ?? null,
          },
        }
      : {}),
  };
}

async function assertMember(workspaceId: string, userId: string, label: string) {
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: { status: true },
  });
  if (!member || member.status !== "ACTIVE") throw badRequest(`${label} must be an active member`);
}

export async function createAssignment(workspaceId: string, userId: string, input: CreateInput) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "chapter.assign");

  await assertMember(workspaceId, input.assigneeId, "Assignee");
  if (input.reviewerId) await assertMember(workspaceId, input.reviewerId, "Reviewer");
  if (input.chapterId) await requireWorkspaceChapter(workspaceId, input.chapterId);

  const deadline = input.deadline ? new Date(input.deadline) : null;
  if (deadline && deadline.getTime() <= Date.now())
    throw badRequest("Deadline must be in the future");

  return prisma.$transaction(async (tx) => {
    const assignment = await tx.chapterAssignment.create({
      data: {
        workspaceId,
        chapterId: input.chapterId ?? null,
        assigneeId: input.assigneeId,
        assignerId: userId,
        reviewerId: input.reviewerId ?? null,
        title: input.title,
        description: input.description ?? null,
        deliverables: input.deliverables ?? null,
        instructions: input.instructions ?? null,
        deadline,
        priority: input.priority,
      },
      include: ASSIGNMENT_INCLUDE,
    });

    if (input.chapterId) {
      await tx.chapterCollaboration.upsert({
        where: { chapterId: input.chapterId },
        create: {
          workspaceId,
          chapterId: input.chapterId,
          workflowStatus: "ASSIGNED",
          createdById: userId,
        },
        update: {},
      });
    }

    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "assignment.created",
      entityType: "assignment",
      entityId: assignment.id,
      payload: {
        assigneeId: input.assigneeId,
        chapterId: input.chapterId ?? null,
        title: input.title,
      },
    });
    const targets = [input.assigneeId, ...(input.reviewerId ? [input.reviewerId] : [])];
    const data = {
      assignmentId: assignment.id,
      chapterId: input.chapterId ?? null,
      title: input.title,
    };

    await queueCollaborationEvent(tx, activity.id, {
      event: "assignment.created",
      workspaceId,
      actorId: userId,
      targets,
      data,
    });

    // Scheduled reminder via the outbox's availableAt — no extra cron needed.
    if (deadline) {
      const fireAt = new Date(deadline.getTime() - REMINDER_LEAD_MS);
      if (fireAt.getTime() > Date.now()) {
        await queueCollaborationEvent(
          tx,
          activity.id,
          {
            event: "assignment.deadline_approaching",
            workspaceId,
            actorId: userId,
            targets: [input.assigneeId],
            data: { ...data, deadline: deadline.toISOString() },
          },
          {
            availableAt: fireAt,
            idempotencyKey: `collab:deadline:${assignment.id}:${deadline.getTime()}`,
          },
        );
      }
    }
    return mapAssignment(assignment);
  });
}

export async function listWorkspaceAssignments(
  workspaceId: string,
  userId: string,
  query: PaginationQuery & { status?: string; chapterId?: string; assigneeId?: string },
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const { page, pageSize, skip, take } = getPagination(query);

  const where = {
    workspaceId,
    ...(query.status ? { status: query.status as AssignmentStatus } : {}),
    ...(query.chapterId ? { chapterId: query.chapterId } : {}),
    ...(query.assigneeId ? { assigneeId: query.assigneeId } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.chapterAssignment.findMany({
      where,
      skip,
      take,
      orderBy: [{ deadline: "asc" }, { createdAt: "desc" }],
      include: ASSIGNMENT_INCLUDE,
    }),
    prisma.chapterAssignment.count({ where }),
  ]);
  return paginatedResult(rows.map(mapAssignment), total, page, pageSize);
}

/** Cross-workspace "my work" list for the collaboration dashboard. */
export async function listMyAssignments(
  userId: string,
  query: PaginationQuery & { status?: string },
) {
  const { page, pageSize, skip, take } = getPagination(query);
  const where = {
    assigneeId: userId,
    workspace: { archivedAt: null },
    ...(query.status
      ? { status: query.status as AssignmentStatus }
      : { status: { notIn: ["CANCELLED" as const] } }),
  };
  const [rows, total] = await Promise.all([
    prisma.chapterAssignment.findMany({
      where,
      skip,
      take,
      orderBy: [{ deadline: "asc" }, { createdAt: "desc" }],
      include: ASSIGNMENT_INCLUDE,
    }),
    prisma.chapterAssignment.count({ where }),
  ]);
  return paginatedResult(rows.map(mapAssignment), total, page, pageSize);
}

async function requireAssignment(workspaceId: string, assignmentId: string) {
  const assignment = await prisma.chapterAssignment.findFirst({
    where: { id: assignmentId, workspaceId },
  });
  if (!assignment) throw notFound("Assignment not found");
  return assignment;
}

export async function updateAssignment(
  workspaceId: string,
  userId: string,
  assignmentId: string,
  input: UpdateInput,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "chapter.assign");
  const existing = await requireAssignment(workspaceId, assignmentId);
  if (existing.status === "COMPLETED" || existing.status === "CANCELLED") {
    throw conflict("This assignment is already closed");
  }
  if (input.reviewerId) await assertMember(workspaceId, input.reviewerId, "Reviewer");

  const deadline =
    input.deadline === undefined ? undefined : input.deadline ? new Date(input.deadline) : null;
  if (deadline && deadline.getTime() <= Date.now())
    throw badRequest("Deadline must be in the future");

  return prisma.$transaction(async (tx) => {
    const updated = await tx.chapterAssignment.update({
      where: { id: assignmentId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.deliverables !== undefined ? { deliverables: input.deliverables } : {}),
        ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
        ...(deadline !== undefined ? { deadline } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.reviewerId !== undefined ? { reviewerId: input.reviewerId } : {}),
      },
      include: ASSIGNMENT_INCLUDE,
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "assignment.updated",
      entityType: "assignment",
      entityId: assignmentId,
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "assignment.updated",
      workspaceId,
      actorId: userId,
      targets: [existing.assigneeId, ...(updated.reviewerId ? [updated.reviewerId] : [])],
      data: { assignmentId, chapterId: existing.chapterId },
    });
    if (deadline && deadline.getTime() - REMINDER_LEAD_MS > Date.now()) {
      await queueCollaborationEvent(
        tx,
        activity.id,
        {
          event: "assignment.deadline_approaching",
          workspaceId,
          actorId: userId,
          targets: [existing.assigneeId],
          data: { assignmentId, chapterId: existing.chapterId, deadline: deadline.toISOString() },
        },
        {
          availableAt: new Date(deadline.getTime() - REMINDER_LEAD_MS),
          idempotencyKey: `collab:deadline:${assignmentId}:${deadline.getTime()}`,
        },
      );
    }
    return mapAssignment(updated);
  });
}

export async function transitionAssignment(
  workspaceId: string,
  userId: string,
  assignmentId: string,
  input: StatusInput,
) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  const existing = await requireAssignment(workspaceId, assignmentId);
  const next = input.status as AssignmentStatus;

  if (!TRANSITIONS[existing.status].includes(next)) {
    throw conflict(`Cannot move an assignment from ${existing.status} to ${next}`);
  }

  const isAssignee = existing.assigneeId === userId;
  const isManager = ctx.capabilities.has("chapter.assign");
  const canReview = ctx.capabilities.has("review.approve") || isManager;

  if (next === "CANCELLED") {
    if (!isManager) throw forbidden("Only a manager can cancel an assignment");
  } else if (next === "COMPLETED" || next === "CHANGES_REQUESTED") {
    if (!canReview) throw forbidden("You do not have review authority for this assignment");
    if (isAssignee && !ctx.settings.review.allowSelfApproval) {
      throw forbidden("You cannot review your own work in this workspace");
    }
  } else if (!isAssignee && !isManager) {
    throw forbidden("Only the assignee can move this assignment forward");
  }

  const event =
    next === "SUBMITTED"
      ? "assignment.submitted"
      : next === "CHANGES_REQUESTED"
        ? "assignment.changes_requested"
        : next === "COMPLETED"
          ? "assignment.completed"
          : next === "CANCELLED"
            ? "assignment.cancelled"
            : "assignment.updated";

  return prisma.$transaction(async (tx) => {
    const updated = await tx.chapterAssignment.update({
      where: { id: assignmentId },
      data: {
        status: next,
        ...(next === "SUBMITTED" ? { submittedAt: new Date() } : {}),
        ...(next === "COMPLETED" ? { completedAt: new Date() } : {}),
      },
      include: ASSIGNMENT_INCLUDE,
    });

    const chapterState = CHAPTER_STATE[next];
    if (next === "COMPLETED") {
      await recordContribution(tx, {
        workspaceId,
        userId: existing.assigneeId,
        kind: "WRITING",
        chapterId: existing.chapterId ?? null,
        assignmentId,
        sourceKey: `assignment:${assignmentId}`,
      });
    }
    if (existing.chapterId && chapterState) {
      await tx.chapterCollaboration.upsert({
        where: { chapterId: existing.chapterId },
        create: {
          workspaceId,
          chapterId: existing.chapterId,
          workflowStatus: chapterState as never,
          createdById: userId,
        },
        update: { workflowStatus: chapterState as never },
      });
    }

    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: `assignment.${next.toLowerCase()}`,
      entityType: "assignment",
      entityId: assignmentId,
      payload: { note: input.note ?? null, chapterId: existing.chapterId },
    });

    const targets =
      next === "SUBMITTED"
        ? [existing.assignerId, ...(existing.reviewerId ? [existing.reviewerId] : [])]
        : [existing.assigneeId, ...(existing.reviewerId ? [existing.reviewerId] : [])];

    await queueCollaborationEvent(tx, activity.id, {
      event,
      workspaceId,
      actorId: userId,
      targets,
      data: { assignmentId, chapterId: existing.chapterId, note: input.note ?? null },
    });
    return mapAssignment(updated);
  });
}

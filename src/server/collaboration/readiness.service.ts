import { prisma } from "@/server/database/prisma";
import { forbidden } from "@/server/core/errors";
import {
  getWorkspaceContext,
  MEMBER_USER_SELECT,
  recordActivity,
  requireCapability,
} from "./collaboration.core";
import { queueCollaborationEvent } from "./collaboration.events";
import { workspaceSettingsSchema } from "./collaboration.schemas";

export interface ReadinessCheck {
  key: string;
  status: "pass" | "fail" | "warn";
  blocking: boolean;
  count: number;
}

const MR_TERMINAL = ["MERGED", "CLOSED", "REJECTED"] as const;

function deriveWorkflow(chapter: {
  status: string;
  wordCount: number;
  collaboration: { workflowStatus: string } | null;
}): string {
  if (chapter.collaboration) return chapter.collaboration.workflowStatus;
  if (chapter.status === "PUBLISHED") return "PUBLISHED";
  if (chapter.status === "ARCHIVED") return "ARCHIVED";
  return chapter.wordCount > 0 ? "DRAFT" : "NOT_STARTED";
}

/**
 * Live publication-readiness checklist (PRD §13). Nothing is cached: the
 * answer always reflects the current chapters, requests and approvals.
 */
export async function getPublicationReadiness(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  requireCapability(ctx, "content.read");
  const workspace = ctx.workspace;
  const checks: ReadinessCheck[] = [];

  let contentTitle: string | null = null;
  let hasText = false;
  let unfinishedChapters = 0;
  let chapterCount = 0;

  if (workspace.bookId) {
    const book = await prisma.book.findUnique({
      where: { id: workspace.bookId },
      select: { title: true, wordCount: true },
    });
    contentTitle = book?.title ?? null;
    hasText = (book?.wordCount ?? 0) > 0;

    const chapters = await prisma.chapter.findMany({
      where: { bookId: workspace.bookId },
      select: {
        id: true,
        status: true,
        wordCount: true,
        collaboration: { select: { workflowStatus: true } },
      },
    });
    const active = chapters.filter((chapter) => deriveWorkflow(chapter) !== "ARCHIVED");
    chapterCount = active.length;
    unfinishedChapters = active.filter((chapter) => {
      const workflow = deriveWorkflow(chapter);
      return workflow !== "APPROVED" && workflow !== "PUBLISHED";
    }).length;

    checks.push({
      key: "chapters",
      status: active.length > 0 ? "pass" : "fail",
      blocking: true,
      count: active.length,
    });
    checks.push({
      key: "chapterApprovals",
      status: unfinishedChapters === 0 ? "pass" : "fail",
      blocking: true,
      count: unfinishedChapters,
    });
  } else {
    const article = await prisma.article.findUnique({
      where: { id: workspace.articleId! },
      select: { title: true, contentText: true },
    });
    contentTitle = article?.title ?? null;
    hasText = Boolean(article?.contentText.trim());
  }

  checks.unshift({
    key: "content",
    status: hasText ? "pass" : "fail",
    blocking: true,
    count: hasText ? 1 : 0,
  });

  const [openRequests, unresolvedConflicts, openAssignments, primaryCredits, openThreads] =
    await Promise.all([
      prisma.mergeRequest.count({ where: { workspaceId, status: { notIn: [...MR_TERMINAL] } } }),
      prisma.mergeConflict.count({
        where: {
          resolution: "UNRESOLVED",
          mergeRequest: { workspaceId, status: { notIn: [...MR_TERMINAL] } },
        },
      }),
      prisma.chapterAssignment.count({
        where: { workspaceId, status: { notIn: ["COMPLETED", "CANCELLED"] } },
      }),
      prisma.contributorCredit.count({ where: { workspaceId, kind: "PRIMARY_AUTHOR" } }),
      prisma.discussionThread.count({
        where: { workspaceId, resolvedAt: null, rootComment: { status: "VISIBLE" } },
      }),
    ]);

  checks.push(
    {
      key: "mergeRequests",
      status: openRequests === 0 ? "pass" : "fail",
      blocking: true,
      count: openRequests,
    },
    {
      key: "conflicts",
      status: unresolvedConflicts === 0 ? "pass" : "fail",
      blocking: true,
      count: unresolvedConflicts,
    },
    {
      key: "assignments",
      status: openAssignments === 0 ? "pass" : "fail",
      blocking: true,
      count: openAssignments,
    },
    {
      key: "credits",
      status: primaryCredits > 0 ? "pass" : "fail",
      blocking: true,
      count: primaryCredits,
    },
    {
      key: "discussions",
      status: openThreads === 0 ? "pass" : "warn",
      blocking: false,
      count: openThreads,
    },
  );

  const approvedAt = workspace.publicationApprovedAt;
  const approvalRequired = ctx.settings.publication.ownerApprovalRequired;

  if (approvalRequired) {
    checks.push({
      key: "ownerApproval",
      status: approvedAt ? "pass" : "fail",
      blocking: true,
      count: approvedAt ? 1 : 0,
    });
  }

  // An approval granted before later edits is flagged, not silently trusted.
  let approvalStale = false;
  if (approvedAt) {
    const [newRevisions, newMerges] = await Promise.all([
      workspace.bookId
        ? prisma.chapterRevision.count({ where: { workspaceId, createdAt: { gt: approvedAt } } })
        : prisma.articleRevision.count({ where: { workspaceId, createdAt: { gt: approvedAt } } }),
      prisma.mergeRequest.count({ where: { workspaceId, mergedAt: { gt: approvedAt } } }),
    ]);
    approvalStale = newRevisions + newMerges > 0;
    checks.push({
      key: "approvalFresh",
      status: approvalStale ? "warn" : "pass",
      blocking: false,
      count: newRevisions + newMerges,
    });
  }

  const approver = workspace.publicationApprovedById
    ? await prisma.user.findUnique({
        where: { id: workspace.publicationApprovedById },
        select: MEMBER_USER_SELECT,
      })
    : null;

  return {
    contentTitle,
    chapterCount,
    ready: checks.every((check) => !check.blocking || check.status === "pass"),
    approvalRequired,
    approvedAt: approvedAt?.toISOString() ?? null,
    approvedBy: approver,
    approvalStale,
    isOwner: ctx.isOwner,
    checks,
  };
}

export async function approvePublication(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  if (!ctx.isOwner) throw forbidden("Only the project owner can approve publication");

  await prisma.$transaction(async (tx) => {
    await tx.collaborationWorkspace.update({
      where: { id: workspaceId },
      data: { publicationApprovedAt: new Date(), publicationApprovedById: userId },
    });
    const activity = await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "publication.approved",
      entityType: "workspace",
      entityId: workspaceId,
    });
    const targets = await tx.workspaceMember.findMany({
      where: { workspaceId, status: "ACTIVE" },
      select: { userId: true },
    });
    await queueCollaborationEvent(tx, activity.id, {
      event: "publication.approved",
      workspaceId,
      actorId: userId,
      targets: targets.map((member) => member.userId),
    });
  });
  return { approved: true as const };
}

export async function revokePublicationApproval(workspaceId: string, userId: string) {
  const ctx = await getWorkspaceContext(workspaceId, userId);
  if (!ctx.isOwner) throw forbidden("Only the project owner can revoke publication approval");

  await prisma.$transaction(async (tx) => {
    await tx.collaborationWorkspace.update({
      where: { id: workspaceId },
      data: { publicationApprovedAt: null, publicationApprovedById: null },
    });
    await recordActivity(tx, {
      workspaceId,
      actorId: userId,
      type: "publication.approval_revoked",
      entityType: "workspace",
      entityId: workspaceId,
    });
  });
  return { approved: false as const };
}

/**
 * Server-side publication gate (PRD §16). Called by the existing publishing
 * service. Solo works without a workspace are completely unaffected, and this
 * never publishes anything by itself.
 */
export async function assertCollaborationPublicationAllowed(
  targetType: "BOOK" | "ARTICLE",
  targetId: string,
): Promise<void> {
  const workspace = await prisma.collaborationWorkspace.findFirst({
    where: targetType === "BOOK" ? { bookId: targetId } : { articleId: targetId },
    select: { id: true, archivedAt: true, settings: true, publicationApprovedAt: true },
  });
  if (!workspace || workspace.archivedAt) return;

  const settings = workspaceSettingsSchema.parse(workspace.settings ?? {});
  if (!settings.publication.ownerApprovalRequired) return;
  if (workspace.publicationApprovedAt) return;

  throw forbidden(
    "This collaborative work needs owner approval before publishing. Open the workspace readiness tab.",
  );
}

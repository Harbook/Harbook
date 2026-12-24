import { prisma } from "@/server/database/prisma";
import { createNotification } from "@/server/notifications/notification.service";
import { createLogger } from "@/server/core/logger";
import type { OutboxHandler } from "@/server/jobs/outbox.service";
import type { CollaborationEventPayload } from "./collaboration.events";

const logger = createLogger("collaboration:notifications");

const EVENT_TITLES: Record<string, string> = {
  "invitation.created": "{actor} invited you to collaborate on “{project}”",
  "member.joined": "{actor} joined “{project}”",
  "invitation.declined": "{actor} declined your invitation to “{project}”",
  "membership.requested": "{actor} requested to join “{project}”",
  "membership.approved": "Your request to join “{project}” was approved",
  "membership.rejected": "Your request to join “{project}” was reviewed",
  "member.role_changed": "Your role in “{project}” was updated",
  "member.removed": "You were removed from “{project}”",
  "member.left": "{actor} left “{project}”",
  "ownership.transferred": "You are now the owner of “{project}”",
  "chapter.created": "{actor} added a new chapter to “{project}”",
  "chapter.status_changed": "A chapter status changed in “{project}”",
  "chapter.reviewers_updated": "You were set as a reviewer in “{project}”",
  "chapter.revision_created": "{actor} saved a revision in “{project}”",
  "assignment.created": "{actor} assigned you work in “{project}”",
  "assignment.updated": "An assignment was updated in “{project}”",
  "assignment.submitted": "{actor} submitted work for review in “{project}”",
  "assignment.changes_requested": "Changes were requested on your work in “{project}”",
  "assignment.completed": "Your work in “{project}” was approved",
  "assignment.cancelled": "An assignment in “{project}” was cancelled",
  "assignment.deadline_approaching": "A deadline is approaching in “{project}”",
  "discussion.reply": "{actor} replied to a discussion in “{project}”",
  "discussion.resolved": "{actor} resolved a discussion in “{project}”",
  "discussion.reopened": "{actor} reopened a discussion in “{project}”",
  "mention.created": "{actor} mentioned you in “{project}”",
  "branch.created": "{actor} created a branch in “{project}”",
  "mr.created": "{actor} opened Merge Request #{number} in “{project}”",
  "mr.approved": "{actor} approved Merge Request #{number} in “{project}”",
  "mr.changes_requested": "{actor} requested changes on Merge Request #{number} in “{project}”",
  "mr.rejected": "{actor} rejected Merge Request #{number} in “{project}”",
  "mr.merged": "{actor} merged Merge Request #{number} in “{project}”",
  "mr.closed": "{actor} closed Merge Request #{number} in “{project}”",
  "mr.reopened": "{actor} reopened Merge Request #{number} in “{project}”",
  "mr.comment_added": "{actor} commented on Merge Request #{number} in “{project}”",
  "mr.comment_resolved": "{actor} resolved a review thread in “{project}”",
  "mr.comment_reopened": "{actor} reopened a review thread in “{project}”",
  "contribution.recorded": "{actor} recorded a contribution for you in “{project}”",
  "contribution.voided": "A contribution of yours was voided in “{project}”",
  "credit.added": "{actor} added you to the credits of “{project}”",
  "publication.approved": "{actor} approved “{project}” for publication",
  "withdrawal.created": "{actor} submitted a withdrawal request in “{project}”",
  "withdrawal.reviewed": "Your withdrawal request in “{project}” was reviewed",
  "withdrawal.cancelled": "{actor} cancelled a withdrawal request in “{project}”",
  "withdrawal.completed": "A withdrawal request in “{project}” was completed",
  "revenue.rule_updated": "{actor} updated your revenue share in “{project}”",
  "revenue.distributed": "Revenue from “{project}” was distributed to contributors",
  "opportunity.published": "“{project}” is now open for collaborators",
  "application.submitted": "{actor} applied to collaborate on “{project}”",
  "application.resubmitted": "{actor} updated their application for “{project}”",
  "application.withdrawn": "{actor} withdrew their application from “{project}”",
  "application.reviewed": "A reviewer updated your application for “{project}”",
  "application.accepted": "Your application for “{project}” was accepted",
  "application.contributor_joined": "A new contributor joined “{project}”",
  "application.reviewer_assigned": "{actor} asked you to review an application in “{project}”",
  "opportunity.matched": "A project matching your interests is open for collaboration: “{project}”",
  "opportunity.deadline_approaching": "The application deadline for “{project}” is approaching",
};

/** Stale scheduled reminders must not fire after the work moved on. */
/** Stale scheduled reminders must not fire after the work moved on. */
async function shouldDeliver(payload: CollaborationEventPayload): Promise<boolean> {
  if (payload.event === "assignment.deadline_approaching") {
    const assignmentId = payload.data?.assignmentId;
    if (typeof assignmentId !== "string") return false;
    const assignment = await prisma.chapterAssignment.findUnique({
      where: { id: assignmentId },
      select: { status: true, deadline: true },
    });
    if (!assignment || !assignment.deadline) return false;
    if (assignment.status !== "PENDING" && assignment.status !== "IN_PROGRESS") return false;
    return assignment.deadline.toISOString() === payload.data?.deadline;
  }

  if (payload.event === "opportunity.deadline_approaching") {
    const opportunityId = payload.data?.opportunityId;
    if (typeof opportunityId !== "string") return false;
    const opportunity = await prisma.collaborationOpportunity.findUnique({
      where: { id: opportunityId },
      select: { status: true, acceptingApplications: true, deadline: true },
    });
    if (!opportunity?.deadline) return false;
    if (opportunity.status !== "OPEN" || !opportunity.acceptingApplications) return false;
    return opportunity.deadline.toISOString() === payload.data?.deadline;
  }

  return true;
}

export const collaborationEventHandler: OutboxHandler<CollaborationEventPayload> = async ({
  payload,
}) => {
  if (!(await shouldDeliver(payload))) return;

  const workspace = await prisma.collaborationWorkspace.findUnique({
    where: { id: payload.workspaceId },
    select: { id: true, book: { select: { title: true } }, article: { select: { title: true } } },
  });
  const project = workspace?.book?.title ?? workspace?.article?.title ?? "a collaborative project";

  const actor = await prisma.user.findUnique({
    where: { id: payload.actorId },
    select: { name: true, username: true },
  });
  const actorName = actor?.name ?? actor?.username ?? "Someone";

  const chapterId = typeof payload.data?.chapterId === "string" ? payload.data.chapterId : null;
  const threadId = typeof payload.data?.threadId === "string" ? payload.data.threadId : null;
  const mrId = typeof payload.data?.mrId === "string" ? payload.data.mrId : null;
  const requestId = typeof payload.data?.requestId === "string" ? payload.data.requestId : null;
  const applicationId =
    typeof payload.data?.applicationId === "string" ? payload.data.applicationId : null;
  const opportunityId =
    typeof payload.data?.opportunityId === "string" ? payload.data.opportunityId : null;
  // Applicants are NOT workspace members: their events must link to the
  // applicant dashboard, never to a member-only workspace page.
  const applicantFacing = payload.data?.audience === "applicant";
  const path =
    payload.event === "invitation.created"
      ? "/collaboration"
      : applicationId && applicantFacing
        ? `/collaboration/applications/${applicationId}`
        : applicationId
          ? `/collaboration/${payload.workspaceId}/applications/${applicationId}`
          : opportunityId
            ? `/opportunities/${opportunityId}`
            : requestId
              ? `/collaboration/${payload.workspaceId}?tab=withdrawals&request=${requestId}`
              : mrId
                ? `/collaboration/${payload.workspaceId}/merge-requests/${mrId}`
                : threadId
                  ? `/collaboration/${payload.workspaceId}?tab=discussions&thread=${threadId}`
                  : chapterId
                    ? `/collaboration/${payload.workspaceId}/chapters/${chapterId}`
                    : `/collaboration/${payload.workspaceId}`;

  const number = typeof payload.data?.number === "number" ? String(payload.data.number) : "";
  const title = (EVENT_TITLES[payload.event] ?? "Collaboration update on “{project}”")
    .replace("{actor}", actorName)
    .replace("{project}", project)
    .replace("{number}", number);

  for (const target of new Set(payload.targets)) {
    if (target === payload.actorId) continue;
    try {
      await createNotification({
        userId: target,
        type: "collaboration",
        title,
        body: null,
        data: {
          kind: "collaboration",
          event: payload.event,
          workspaceId: payload.workspaceId,
          path,
          ...(payload.data ?? {}),
        },
      });
    } catch (error) {
      logger.warn(
        { err: error, target, event: payload.event },
        "Collaboration notification failed",
      );
    }
  }
};

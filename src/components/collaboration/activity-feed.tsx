"use client";

import { useLocale, useTranslations } from "next-intl";
import { Activity } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/shared/empty-state";
import { formatRelativeTime } from "@/lib/format";
import type { ActivityItem } from "@/hooks/use-collaboration";

/** Activity type → i18n key suffix under collaboration.activity.* */
const ACTIVITY_KEYS: Record<string, string> = {
  "workspace.created": "workspaceCreated",
  "workspace.settings_updated": "settingsUpdated",
  "member.invited": "memberInvited",
  "invitation.revoked": "invitationRevoked",
  "invitation.declined": "invitationDeclined",
  "member.joined": "memberJoined",
  "membership.requested": "membershipRequested",
  "membership.approved": "membershipApproved",
  "membership.rejected": "membershipRejected",
  "member.role_changed": "roleChanged",
  "member.removed": "memberRemoved",
  "member.left": "memberLeft",
  "ownership.transferred": "ownershipTransferred",
  "role.created": "roleCreated",
  "role.deleted": "roleDeleted",
  "chapter.created": "chapterCreated",
  "chapter.status_changed": "chapterStatusChanged",
  "chapter.reviewers_updated": "chapterReviewersUpdated",
  "chapter.revision_created": "chapterRevisionCreated",
  "chapter.revision_restored": "chapterRevisionRestored",
  "chapter.archived": "chapterArchived",
  "assignment.created": "assignmentCreated",
  "assignment.updated": "assignmentUpdated",
  "assignment.pending": "assignmentPending",
  "assignment.in_progress": "assignmentInProgress",
  "assignment.submitted": "assignmentSubmitted",
  "assignment.changes_requested": "assignmentChangesRequested",
  "assignment.completed": "assignmentCompleted",
  "assignment.cancelled": "assignmentCancelled",
  "discussion.created": "discussionCreated",
  "discussion.replied": "discussionReplied",
  "discussion.resolved": "discussionResolved",
  "discussion.reopened": "discussionReopened",
  "discussion.comment_edited": "discussionCommentEdited",
  "discussion.comment_deleted": "discussionCommentDeleted",
  "branch.created": "branchCreated",
  "branch.abandoned": "branchAbandoned",
  "mr.created": "mrCreated",
  "mr.approved": "mrApproved",
  "mr.changes_requested": "mrChangesRequested",
  "mr.rejected": "mrRejected",
  "mr.merged": "mrMerged",
  "mr.closed": "mrClosed",
  "mr.opened": "mrOpened",
  "mr.reopened": "mrReopened",
  "mr.conflict_resolved": "mrConflictResolved",
  "mr.comment_added": "mrCommentAdded",
  "mr.comment_edited": "mrCommentEdited",
  "mr.comment_deleted": "mrCommentDeleted",
  "mr.comment_resolved": "mrCommentResolved",
  "mr.comment_reopened": "mrCommentReopened",
  "contribution.recorded": "contributionRecorded",
  "contribution.voided": "contributionVoided",
  "credit.added": "creditAdded",
  "credit.updated": "creditUpdated",
  "credit.removed": "creditRemoved",
  "credit.suggested": "creditSuggested",
  "publication.approved": "publicationApproved",
  "publication.approval_revoked": "publicationApprovalRevoked",
  "withdrawal.created": "withdrawalCreated",
  "withdrawal.review_started": "withdrawalReviewStarted",
  "withdrawal.info_requested": "withdrawalInfoRequested",
  "withdrawal.approved": "withdrawalApproved",
  "withdrawal.rejected": "withdrawalRejected",
  "withdrawal.cancelled": "withdrawalCancelled",
  "withdrawal.completed": "withdrawalCompleted",
  "revenue.rule_updated": "revenueRuleUpdated",
  "revenue.rule_removed": "revenueRuleRemoved",
  "revenue.distributed": "revenueDistributed",
  "opportunity.created": "opportunityCreated",
  "opportunity.updated": "opportunityUpdated",
  "opportunity.status_changed": "opportunityStatusChanged",
  "opportunity.role_added": "opportunityRoleAdded",
  "opportunity.role_updated": "opportunityRoleUpdated",
  "opportunity.role_removed": "opportunityRoleRemoved",
  "application.submitted": "applicationSubmitted",
  "application.resubmitted": "applicationResubmitted",
  "application.withdrawn": "applicationWithdrawn",
  "application.reviewed": "applicationReviewed",
  "application.accepted": "applicationAccepted",
  "application.reviewer_assigned": "applicationReviewerAssigned",
};

export function ActivityFeed({ items }: { items: ActivityItem[] }) {
  const t = useTranslations("collaboration");
  const locale = useLocale();

  if (items.length === 0) {
    return <EmptyState icon={Activity} title={t("activityEmpty")} />;
  }

  return (
    <ul className="space-y-2">
      {items.map((item) => {
        const key = ACTIVITY_KEYS[item.type];
        const actorName = item.actor?.name ?? item.actor?.username ?? "—";
        return (
          <li key={item.id} className="flex items-center gap-3 rounded-lg border p-3">
            <Avatar src={item.actor?.avatarUrl ?? null} name={actorName} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                <span className="font-medium">{actorName}</span>{" "}
                <span className="text-muted-foreground">
                  {key ? t(`activity.${key}`) : item.type}
                </span>
              </p>
              <p className="text-[11px] text-muted-foreground">
                {formatRelativeTime(item.createdAt, locale)}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

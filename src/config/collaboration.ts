/**
 * Collaboration capability catalog (client-safe).
 * Authorization is capability-based, never role-name-based (PRD §4.2).
 * Server enforcement lives in collaboration.core.ts; the UI uses the same
 * catalog to render role/permission pickers.
 */
export const CAPABILITIES = [
  "workspace.settings",
  "members.invite",
  "members.manage",
  "membership.review",
  "content.read",
  "content.edit",
  "chapter.create",
  "chapter.assign",
  "branch.create",
  "mr.create",
  "mr.review",
  "mr.merge",
  "review.approve",
  "discussion.participate",
  "discussion.moderate",
  "contribution.record",
  "credit.manage",
  "withdrawal.review",
  "revenue.manage",
  "opportunity.manage",
  "application.review",
  "publish",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

const CAPABILITY_SET = new Set<string>(CAPABILITIES);

export function isCapability(value: string): value is Capability {
  return CAPABILITY_SET.has(value);
}

/** i18n key suffixes under collaboration.capabilities.* */
export const CAPABILITY_LABELS: Record<Capability, string> = {
  "workspace.settings": "workspaceSettings",
  "members.invite": "membersInvite",
  "members.manage": "membersManage",
  "membership.review": "membershipReview",
  "content.read": "contentRead",
  "content.edit": "contentEdit",
  "chapter.create": "chapterCreate",
  "chapter.assign": "chapterAssign",
  "branch.create": "branchCreate",
  "mr.create": "mrCreate",
  "mr.review": "mrReview",
  "mr.merge": "mrMerge",
  "review.approve": "reviewApprove",
  "discussion.participate": "discussionParticipate",
  "discussion.moderate": "discussionModerate",
  "contribution.record": "contributionRecord",
  "credit.manage": "creditManage",
  "withdrawal.review": "withdrawalReview",
  "revenue.manage": "revenueManage",
  "opportunity.manage": "opportunityManage",
  "application.review": "applicationReview",
  publish: "publish",
};

export const BUILTIN_ROLES = [
  "OWNER",
  "CO_AUTHOR",
  "EDITOR",
  "WRITER",
  "REVIEWER",
  "RESEARCHER",
  "VIEWER",
] as const;
export type BuiltinRole = (typeof BUILTIN_ROLES)[number];

/** OWNER is never assignable — ownership moves only via explicit transfer. */
export const ASSIGNABLE_ROLES = [
  "CO_AUTHOR",
  "EDITOR",
  "WRITER",
  "REVIEWER",
  "RESEARCHER",
  "VIEWER",
] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

const ROLE_CAPABILITIES: Record<BuiltinRole, readonly Capability[]> = {
  OWNER: CAPABILITIES,
  CO_AUTHOR: [
    "content.read",
    "content.edit",
    "chapter.create",
    "chapter.assign",
    "branch.create",
    "mr.create",
    "mr.review",
    "review.approve",
    "application.review",
    "discussion.participate",
    "discussion.moderate",
    "members.invite",
    "contribution.record",
  ],
  EDITOR: [
    "content.read",
    "content.edit",
    "chapter.assign",
    "mr.review",
    "credit.manage",
    "contribution.record",
    "review.approve",
    "discussion.participate",
    "discussion.moderate",
    "members.invite",
    "withdrawal.review",
    "application.review",
  ],
  WRITER: ["content.read", "content.edit", "branch.create", "mr.create", "discussion.participate"],
  REVIEWER: ["content.read", "mr.review", "review.approve", "discussion.participate"],
  RESEARCHER: ["content.read", "discussion.participate"],
  VIEWER: ["content.read"],
};

/** Custom role permissions fully replace the builtin defaults when present. */
export function resolveCapabilities(
  builtinRole: BuiltinRole,
  customPermissions?: string[] | null,
): Set<Capability> {
  if (customPermissions && customPermissions.length > 0) {
    return new Set(customPermissions.filter(isCapability));
  }
  return new Set(ROLE_CAPABILITIES[builtinRole]);
}

export interface WorkspaceSettings {
  membership: {
    whoCanInvite: "OWNER" | "MANAGERS" | "ALL_CONTRIBUTORS";
    allowJoinRequests: boolean;
  };
  editing: {
    directEditingEnabled: boolean;
    branchesEnabled: boolean;
    mergeRequestsRequired: boolean;
  };
  review: { approvalsRequired: number; allowSelfApproval: boolean };
  publication: { ownerApprovalRequired: boolean };
  discussions: { allowEveryoneMention: boolean };
  attribution: { showEditors: boolean; showResearchers: boolean; showAcknowledgements: boolean };
  applicationReview: { requiredApprovals: number; ownerApprovalRequired: boolean };
}

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  membership: { whoCanInvite: "MANAGERS", allowJoinRequests: false },
  editing: { directEditingEnabled: true, branchesEnabled: true, mergeRequestsRequired: false },
  review: { approvalsRequired: 1, allowSelfApproval: false },
  publication: { ownerApprovalRequired: true },
  discussions: { allowEveryoneMention: false },
  attribution: { showEditors: true, showResearchers: true, showAcknowledgements: true },
  applicationReview: { requiredApprovals: 1, ownerApprovalRequired: true },
};

export const CONTRIBUTION_KINDS = [
  "WRITING",
  "REVISION",
  "CHAPTER_CREATED",
  "RESEARCH",
  "EDITING",
  "REVIEW",
  "REFERENCES",
  "TRANSLATION",
  "OTHER",
] as const;
export type ContributionKindValue = (typeof CONTRIBUTION_KINDS)[number];

/** Declaration order == public display order. */
export const CREDIT_KINDS = [
  "PRIMARY_AUTHOR",
  "CO_AUTHOR",
  "EDITOR",
  "RESEARCHER",
  "CONTRIBUTOR",
  "ACKNOWLEDGEMENT",
] as const;
export type CreditKindValue = (typeof CREDIT_KINDS)[number];

/** Default discussion channels seeded lazily per workspace. */
export const DEFAULT_DISCUSSION_CHANNELS = [
  { key: "general", name: "General", postCapability: null, sortOrder: 0 },
  { key: "editorial", name: "Editorial", postCapability: null, sortOrder: 1 },
  { key: "research", name: "Research", postCapability: null, sortOrder: 2 },
  {
    key: "announcements",
    name: "Announcements",
    postCapability: "discussion.moderate",
    sortOrder: 3,
  },
] as const;

/**
 * Comment targets that belong to a private workspace. The public social
 * API must never read, edit or like these (PRD §21 workspace isolation).
 */
export function isPrivateCommentTarget(targetType: string): boolean {
  return (
    targetType === "WORKSPACE" ||
    targetType === "WORKSPACE_CHAPTER" ||
    targetType === "MERGE_REQUEST"
  );
}

export const WITHDRAWAL_TYPES = ["CONTRIBUTION", "CHAPTER"] as const;
export type WithdrawalTypeValue = (typeof WITHDRAWAL_TYPES)[number];

export const WITHDRAWAL_STATUSES = [
  "PENDING",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
  "COMPLETED",
] as const;
export type WithdrawalStatusValue = (typeof WITHDRAWAL_STATUSES)[number];

/** Statuses that still hold an active claim on the target. */
export const WITHDRAWAL_OPEN_STATUSES: readonly WithdrawalStatusValue[] = [
  "PENDING",
  "UNDER_REVIEW",
  "APPROVED",
];

export const OPPORTUNITY_STATUSES = ["DRAFT", "OPEN", "PAUSED", "CLOSED"] as const;
export type OpportunityStatusValue = (typeof OPPORTUNITY_STATUSES)[number];

export const OPPORTUNITY_INTERACTIONS = [
  "VIEWED",
  "DISMISSED",
  "NOT_INTERESTED",
  "SHOW_LESS",
  "HIDE_PROJECT",
] as const;
export type OpportunityInteractionValue = (typeof OPPORTUNITY_INTERACTIONS)[number];

/** Feed frequency control: one opportunity every N posts, capped per screen. */
export const FEED_OPPORTUNITY_EVERY = 5;
export const FEED_OPPORTUNITY_MAX = 2;

export const APPLICATION_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "UNDER_REVIEW",
  "SHORTLISTED",
  "CHANGES_REQUESTED",
  "ACCEPTED",
  "REJECTED",
  "WITHDRAWN",
  "EXPIRED",
] as const;
export type ApplicationStatusValue = (typeof APPLICATION_STATUSES)[number];

/** Statuses where the applicant still owns an active claim. */
export const APPLICATION_EDITABLE_STATUSES: readonly ApplicationStatusValue[] = [
  "DRAFT",
  "CHANGES_REQUESTED",
];

export const APPLICATION_TERMINAL_STATUSES: readonly ApplicationStatusValue[] = [
  "ACCEPTED",
  "REJECTED",
  "WITHDRAWN",
  "EXPIRED",
];

export const MAX_APPLICATION_ATTACHMENTS = 5;

export const APPLICATION_DECISIONS = [
  "APPROVED",
  "SHORTLISTED",
  "CHANGES_REQUESTED",
  "INFO_REQUESTED",
  "REJECTED",
] as const;
export type ApplicationDecisionValue = (typeof APPLICATION_DECISIONS)[number];

export const COLLABORATION_FEED_FREQUENCIES = ["OFF", "LOW", "NORMAL"] as const;
export type CollaborationFeedFrequencyValue = (typeof COLLABORATION_FEED_FREQUENCIES)[number];

export const COLLABORATION_PROJECT_TYPES = ["BOOK", "ARTICLE"] as const;
export type CollaborationProjectTypeValue = (typeof COLLABORATION_PROJECT_TYPES)[number];

/** How often an opportunity card may appear in the timeline. */
export const FEED_FREQUENCY_RULES: Record<
  CollaborationFeedFrequencyValue,
  { every: number; max: number }
> = {
  OFF: { every: 0, max: 0 },
  LOW: { every: 8, max: 1 },
  NORMAL: { every: FEED_OPPORTUNITY_EVERY, max: FEED_OPPORTUNITY_MAX },
};

/** "Show fewer like this" suppresses the same owner/category for this window. */
export const SHOW_LESS_SUPPRESSION_DAYS = 14;

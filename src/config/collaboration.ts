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
    "discussion.participate",
    "members.invite",
  ],
  EDITOR: [
    "content.read",
    "content.edit",
    "chapter.assign",
    "mr.review",
    "review.approve",
    "discussion.participate",
    "members.invite",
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
}

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  membership: { whoCanInvite: "MANAGERS", allowJoinRequests: false },
  editing: { directEditingEnabled: true, branchesEnabled: true, mergeRequestsRequired: false },
  review: { approvalsRequired: 1, allowSelfApproval: false },
  publication: { ownerApprovalRequired: true },
};

import { emailSchema, usernameSchema, z } from "@/server/core/validation";
import { ASSIGNABLE_ROLES, CAPABILITIES, type Capability } from "@/config/collaboration";

/** Governance settings (PRD §16). Stored as JSON, parsed with defaults on read. */
export const workspaceSettingsSchema = z
  .object({
    membership: z
      .object({
        whoCanInvite: z.enum(["OWNER", "MANAGERS", "ALL_CONTRIBUTORS"]).default("MANAGERS"),
        allowJoinRequests: z.boolean().default(false),
      })
      .default({}),
    editing: z
      .object({
        directEditingEnabled: z.boolean().default(true),
        branchesEnabled: z.boolean().default(true),
        mergeRequestsRequired: z.boolean().default(false),
      })
      .default({}),
    review: z
      .object({
        approvalsRequired: z.number().int().min(0).max(5).default(1),
        allowSelfApproval: z.boolean().default(false),
      })
      .default({}),
    publication: z
      .object({ ownerApprovalRequired: z.boolean().default(true) })
      .default({}),
    discussions: z
      .object({ allowEveryoneMention: z.boolean().default(false) })
      .default({}),
    attribution: z
      .object({
        showEditors: z.boolean().default(true),
        showResearchers: z.boolean().default(true),
        showAcknowledgements: z.boolean().default(true),
      })
      .default({}),
    applicationReview: z
      .object({
        requiredApprovals: z.number().int().min(1).max(5).default(1),
        ownerApprovalRequired: z.boolean().default(true),
      })
      .default({}),
  })
  .default({});

export const assignableRoleSchema = z.enum(ASSIGNABLE_ROLES);

export const createWorkspaceSchema = z
  .object({
    bookId: z.string().min(1).max(64).optional(),
    articleId: z.string().min(1).max(64).optional(),
  })
  .refine((v) => Boolean(v.bookId) !== Boolean(v.articleId), {
    message: "Provide exactly one of bookId or articleId",
  });

export const updateSettingsSchema = z.object({ settings: workspaceSettingsSchema });

export const inviteMemberSchema = z
  .object({
    username: usernameSchema.optional(),
    email: emailSchema.optional(),
    role: assignableRoleSchema.default("WRITER"),
    message: z.string().trim().max(500).optional(),
  })
  .refine((v) => Boolean(v.username) !== Boolean(v.email), {
    message: "Provide exactly one of username or email",
  });

export const respondInvitationSchema = z
  .object({
    token: z.string().min(20).max(200).optional(),
    invitationId: z.string().min(1).max(64).optional(),
    accept: z.boolean(),
  })
  .refine((v) => Boolean(v.token) !== Boolean(v.invitationId), {
    message: "Provide exactly one of token or invitationId",
  });

export const joinRequestSchema = z.object({ message: z.string().trim().max(500).optional() });

export const reviewJoinRequestSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  role: assignableRoleSchema.default("WRITER"),
});

export const changeRoleSchema = z
  .object({
    role: assignableRoleSchema.optional(),
    customRoleId: z.string().min(1).max(64).optional(),
  })
  .refine((v) => Boolean(v.role) !== Boolean(v.customRoleId), {
    message: "Provide exactly one of role or customRoleId",
  });

export const transferOwnershipSchema = z.object({ userId: z.string().min(1).max(64) });

const capabilityEnum = z.enum(CAPABILITIES as unknown as [Capability, ...Capability[]]);

export const createCustomRoleSchema = z.object({
  name: z.string().trim().min(1).max(40),
  permissions: z.array(capabilityEnum).min(1).max(CAPABILITIES.length),
});
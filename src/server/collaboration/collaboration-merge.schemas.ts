import { paginationQuerySchema, z } from "@/server/core/validation";
import { TITLE_MAX_LENGTH } from "@/config/constants";

const tiptapDocument = z.record(z.unknown());

export const BRANCH_STATUSES = ["ACTIVE", "SUBMITTED", "MERGED", "ABANDONED"] as const;
export const MERGE_REQUEST_STATUSES = [
  "DRAFT",
  "OPEN",
  "UNDER_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
  "REJECTED",
  "MERGED",
  "CLOSED",
] as const;
export const REVIEW_DECISIONS = ["APPROVED", "CHANGES_REQUESTED", "REJECTED"] as const;
export const CONFLICT_RESOLUTIONS = ["TAKE_OURS", "TAKE_THEIRS", "MANUAL"] as const;

export const createBranchSchema = z
  .object({
    chapterId: z.string().min(1).max(64).optional(),
    articleId: z.string().min(1).max(64).optional(),
    name: z
      .string()
      .trim()
      .toLowerCase()
      .min(2)
      .max(60)
      .regex(/^[a-z0-9][a-z0-9._/-]*$/, "Use letters, numbers, dot, dash, underscore or slash"),
    title: z.string().trim().max(TITLE_MAX_LENGTH).optional(),
  })
  .refine((value) => Boolean(value.chapterId) !== Boolean(value.articleId), {
    message: "Provide exactly one of chapterId or articleId",
  });

export const listBranchesSchema = paginationQuerySchema.extend({
  status: z.enum(BRANCH_STATUSES).optional(),
  mine: z.coerce.boolean().optional(),
});

export const branchContentSchema = z.object({
  content: tiptapDocument,
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH).optional(),
  expectedUpdatedAt: z.string().datetime().optional(),
});

export const createMergeRequestSchema = z.object({
  branchId: z.string().min(1).max(64),
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH),
  description: z.string().trim().max(4000).optional(),
  reviewerIds: z.array(z.string().min(1).max(64)).max(10).default([]),
  draft: z.boolean().default(false),
});

export const listMergeRequestsSchema = paginationQuerySchema.extend({
  status: z.enum(MERGE_REQUEST_STATUSES).optional(),
  mine: z.coerce.boolean().optional(),
  reviewRequested: z.coerce.boolean().optional(),
});

export const updateMergeRequestSchema = z.object({
  action: z.enum(["OPEN", "CLOSE", "REOPEN"]),
});

export const reviewMergeRequestSchema = z.object({
  decision: z.enum(REVIEW_DECISIONS),
  note: z.string().trim().max(2000).optional(),
});

export const resolveConflictSchema = z
  .object({
    blockKey: z.string().min(1).max(120),
    resolution: z.enum(CONFLICT_RESOLUTIONS),
    node: tiptapDocument.optional(),
  })
  .refine((value) => value.resolution !== "MANUAL" || Boolean(value.node), {
    message: "MANUAL resolution requires a node",
  });

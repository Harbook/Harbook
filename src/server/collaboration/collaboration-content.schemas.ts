import { z } from "@/server/core/validation";
import { TITLE_MAX_LENGTH } from "@/config/constants";
import { paginationQuerySchema } from "@/server/core/validation";

const tiptapDocument = z.record(z.unknown());

export const CHAPTER_WORKFLOW_STATUSES = [
  "NOT_STARTED",
  "ASSIGNED",
  "DRAFT",
  "IN_PROGRESS",
  "SUBMITTED_FOR_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
  "PUBLISHED",
  "ARCHIVED",
] as const;

export const ASSIGNMENT_STATUSES = [
  "PENDING",
  "IN_PROGRESS",
  "SUBMITTED",
  "CHANGES_REQUESTED",
  "COMPLETED",
  "CANCELLED",
] as const;

export const ASSIGNMENT_PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;

export const createChapterSchema = z.object({
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH),
  description: z.string().trim().max(2000).optional(),
  orderIndex: z.coerce.number().int().min(0).max(10_000).optional(),
  isFreePreview: z.boolean().default(false),
});

export const updateChapterSchema = z.object({
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH).optional(),
  description: z.string().trim().max(2000).nullish(),
  orderIndex: z.coerce.number().int().min(0).max(10_000).optional(),
  isFreePreview: z.boolean().optional(),
  workflowStatus: z.enum(CHAPTER_WORKFLOW_STATUSES).optional(),
});

export const listChaptersSchema = paginationQuerySchema.extend({
  workflowStatus: z.enum(CHAPTER_WORKFLOW_STATUSES).optional(),
});

export const setReviewersSchema = z.object({
  userIds: z.array(z.string().min(1).max(64)).max(20),
});

export const chapterContentSchema = z.object({
  content: tiptapDocument,
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH).optional(),
  expectedUpdatedAt: z.string().datetime().optional(),
});

export const chapterSnapshotSchema = z.object({ note: z.string().trim().max(200).optional() });

export const restoreRevisionSchema = z.object({
  version: z.coerce.number().int().min(1).max(1_000_000),
});

export const createAssignmentSchema = z.object({
  chapterId: z.string().min(1).max(64).nullish(),
  assigneeId: z.string().min(1).max(64),
  reviewerId: z.string().min(1).max(64).nullish(),
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH),
  description: z.string().trim().max(2000).optional(),
  deliverables: z.string().trim().max(2000).optional(),
  instructions: z.string().trim().max(2000).optional(),
  deadline: z.string().datetime().nullish(),
  priority: z.enum(ASSIGNMENT_PRIORITIES).default("NORMAL"),
});

export const updateAssignmentSchema = z.object({
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH).optional(),
  description: z.string().trim().max(2000).nullish(),
  deliverables: z.string().trim().max(2000).nullish(),
  instructions: z.string().trim().max(2000).nullish(),
  deadline: z.string().datetime().nullish(),
  priority: z.enum(ASSIGNMENT_PRIORITIES).optional(),
  reviewerId: z.string().min(1).max(64).nullish(),
});

export const assignmentStatusSchema = z.object({
  status: z.enum(ASSIGNMENT_STATUSES),
  note: z.string().trim().max(500).optional(),
});

export const listAssignmentsSchema = paginationQuerySchema.extend({
  status: z.enum(ASSIGNMENT_STATUSES).optional(),
  chapterId: z.string().min(1).max(64).optional(),
  assigneeId: z.string().min(1).max(64).optional(),
});

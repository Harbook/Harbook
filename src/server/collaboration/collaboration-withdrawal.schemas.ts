import { paginationQuerySchema, z } from "@/server/core/validation";
import { WITHDRAWAL_STATUSES, WITHDRAWAL_TYPES } from "@/config/collaboration";

export const WITHDRAWAL_REVIEW_ACTIONS = [
  "START_REVIEW",
  "REQUEST_INFO",
  "APPROVE",
  "REJECT",
] as const;

export const listWithdrawalsSchema = paginationQuerySchema.extend({
  status: z.enum(WITHDRAWAL_STATUSES).optional(),
  type: z.enum(WITHDRAWAL_TYPES).optional(),
  mine: z.coerce.boolean().optional(),
});

export const createWithdrawalSchema = z
  .object({
    type: z.enum(WITHDRAWAL_TYPES),
    chapterId: z.string().min(1).max(64).optional(),
    contributionId: z.string().min(1).max(64).optional(),
    reason: z.string().trim().min(10).max(2000),
  })
  .refine(
    (value) =>
      value.type === "CHAPTER"
        ? Boolean(value.chapterId) && !value.contributionId
        : Boolean(value.contributionId) && !value.chapterId,
    { message: "CHAPTER needs chapterId; CONTRIBUTION needs contributionId" },
  );

export const reviewWithdrawalSchema = z.object({
  action: z.enum(WITHDRAWAL_REVIEW_ACTIONS),
  note: z.string().trim().max(1000).optional(),
});

export const cancelWithdrawalSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

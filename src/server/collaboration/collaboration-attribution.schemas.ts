import { paginationQuerySchema, z } from "@/server/core/validation";
import { CONTRIBUTION_KINDS, CREDIT_KINDS } from "@/config/collaboration";

export const listContributionsSchema = paginationQuerySchema.extend({
  userId: z.string().min(1).max(64).optional(),
  kind: z.enum(CONTRIBUTION_KINDS).optional(),
  includeVoided: z.coerce.boolean().default(false),
});

export const createContributionSchema = z.object({
  userId: z.string().min(1).max(64),
  kind: z.enum(CONTRIBUTION_KINDS),
  chapterId: z.string().min(1).max(64).nullish(),
  wordCount: z.coerce.number().int().min(0).max(2_000_000).default(0),
  note: z.string().trim().max(500).optional(),
});

export const voidContributionSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});

export const createCreditSchema = z
  .object({
    userId: z.string().min(1).max(64).optional(),
    displayName: z.string().trim().min(1).max(120).optional(),
    kind: z.enum(CREDIT_KINDS),
    chapterId: z.string().min(1).max(64).nullish(),
    orderIndex: z.coerce.number().int().min(0).max(1000).default(0),
    note: z.string().trim().max(300).optional(),
    isPublic: z.boolean().default(true),
  })
  .refine((v) => Boolean(v.userId) || Boolean(v.displayName), {
    message: "Provide a member or a display name",
  });

export const updateCreditSchema = z.object({
  kind: z.enum(CREDIT_KINDS).optional(),
  orderIndex: z.coerce.number().int().min(0).max(1000).optional(),
  note: z.string().trim().max(300).nullish(),
  isPublic: z.boolean().optional(),
});

export const publicCreditsSchema = z.object({
  targetType: z.enum(["BOOK", "ARTICLE"]),
  targetId: z.string().min(1).max(64),
});

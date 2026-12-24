import { paginationQuerySchema, z } from "@/server/core/validation";
import { MAX_BPS } from "@/config/constants";

export const upsertRevenueRuleSchema = z.object({
  userId: z.string().min(1).max(64),
  shareBps: z.coerce.number().int().min(1).max(MAX_BPS),
  isActive: z.boolean().default(true),
  note: z.string().trim().max(300).optional(),
});

export const listDistributionsSchema = paginationQuerySchema.extend({
  status: z.enum(["PENDING", "DISTRIBUTED", "SKIPPED", "FAILED"]).optional(),
});

export const distributeRevenueSchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(25),
});

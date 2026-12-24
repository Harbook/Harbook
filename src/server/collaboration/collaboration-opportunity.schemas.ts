import { paginationQuerySchema, z } from "@/server/core/validation";
import { TITLE_MAX_LENGTH } from "@/config/constants";
import {
  ASSIGNABLE_ROLES,
  OPPORTUNITY_INTERACTIONS,
  OPPORTUNITY_STATUSES,
} from "@/config/collaboration";

const skillList = z
  .array(z.string().trim().min(1).max(40))
  .max(12)
  .transform((values) => [...new Set(values.map((value) => value.toLowerCase()))]);

export const upsertOpportunitySchema = z.object({
  title: z.string().trim().min(3).max(TITLE_MAX_LENGTH),
  summary: z.string().trim().min(10).max(300),
  description: z.string().trim().max(4000).nullish(),
  isPublic: z.boolean().default(false),
  acceptingApplications: z.boolean().default(false),
  deadline: z.string().datetime().nullish(),
  maxContributors: z.coerce.number().int().min(1).max(500).nullish(),
  skills: skillList.default([]),
  instructions: z.string().trim().max(2000).nullish(),
});

export const opportunityStatusSchema = z.object({
  status: z.enum(OPPORTUNITY_STATUSES),
});

export const createOpportunityRoleSchema = z.object({
  title: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000).nullish(),
  grantedRole: z.enum(ASSIGNABLE_ROLES).default("WRITER"),
  customRoleId: z.string().min(1).max(64).nullish(),
  chapterId: z.string().min(1).max(64).nullish(),
  expectedContribution: z.string().trim().max(1000).nullish(),
  skills: skillList.default([]),
  slots: z.coerce.number().int().min(1).max(50).default(1),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});

export const updateOpportunityRoleSchema = z.object({
  title: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(1000).nullish(),
  expectedContribution: z.string().trim().max(1000).nullish(),
  skills: skillList.optional(),
  slots: z.coerce.number().int().min(1).max(50).optional(),
  isOpen: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).max(1000).optional(),
});

export const listOpportunitiesSchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  role: z.enum(ASSIGNABLE_ROLES).optional(),
  context: z.enum(["feed", "browse"]).default("browse"),
});

export const opportunityInteractionSchema = z.object({
  kind: z.enum(OPPORTUNITY_INTERACTIONS),
});

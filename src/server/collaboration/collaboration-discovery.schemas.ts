import { paginationQuerySchema, z } from "@/server/core/validation";
import {
  ASSIGNABLE_ROLES,
  COLLABORATION_FEED_FREQUENCIES,
  COLLABORATION_PROJECT_TYPES,
} from "@/config/collaboration";

const skillList = z
  .array(z.string().trim().min(1).max(40))
  .max(20)
  .transform((values) => [...new Set(values.map((value) => value.toLowerCase()))]);

export const collaborationPreferenceSchema = z.object({
  isEnabled: z.boolean().default(true),
  preferredRoles: z.array(z.enum(ASSIGNABLE_ROLES)).max(ASSIGNABLE_ROLES.length).default([]),
  preferredCategoryIds: z.array(z.string().min(1).max(64)).max(20).default([]),
  skills: skillList.default([]),
  projectTypes: z.array(z.enum(COLLABORATION_PROJECT_TYPES)).max(2).default([]),
  feedFrequency: z.enum(COLLABORATION_FEED_FREQUENCIES).default("NORMAL"),
  allowInvitations: z.boolean().default(true),
  showInSuggestions: z.boolean().default(true),
  notifyOnMatch: z.boolean().default(true),
});

/** Partial update: omitted keys keep their stored value. */
export const updateCollaborationPreferenceSchema = collaborationPreferenceSchema.partial();

export const suggestedContributorsSchema = paginationQuerySchema;

import { paginationQuerySchema, z } from "@/server/core/validation";

const body = z.string().trim().min(1).max(4000);

export const listMrCommentsSchema = paginationQuerySchema.extend({
  blockKey: z.string().min(1).max(120).optional(),
  state: z.enum(["open", "resolved", "all"]).default("all"),
});

export const createMrCommentSchema = z.object({
  body,
  blockKey: z.string().min(1).max(120).optional(),
  parentId: z.string().min(1).max(64).optional(),
});

export const editMrCommentSchema = z.object({ body });

export const resolveMrCommentSchema = z.object({ resolved: z.boolean() });

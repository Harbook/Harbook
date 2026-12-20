import { paginationQuerySchema, z } from "@/server/core/validation";

const body = z.string().trim().min(1).max(4000);

export const listThreadsSchema = paginationQuerySchema.extend({
  channelId: z.string().min(1).max(64).optional(),
  chapterId: z.string().min(1).max(64).optional(),
  state: z.enum(["open", "resolved", "all"]).default("open"),
});

export const createThreadSchema = z
  .object({
    channelId: z.string().min(1).max(64).optional(),
    chapterId: z.string().min(1).max(64).optional(),
    body,
  })
  .refine((v) => Boolean(v.channelId) !== Boolean(v.chapterId), {
    message: "Provide exactly one of channelId or chapterId",
  });

export const replySchema = z.object({ body });
export const editCommentSchema = z.object({ body });
export const resolveThreadSchema = z.object({ resolved: z.boolean() });
export const mentionSearchSchema = z.object({ q: z.string().trim().max(60).optional() });

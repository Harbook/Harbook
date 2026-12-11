import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { paginationQuerySchema, parseBody, parseQuery, z } from "@/server/core/validation";
import { createComment, listComments } from "@/server/social/comment.service";

const querySchema = paginationQuerySchema.extend({
  targetType: z.enum(["ARTICLE", "BOOK", "CHAPTER", "POST"]),
  targetId: z.string().min(1).max(64),
  parentId: z.string().min(1).max(64).optional(),
});

const createSchema = z.object({
  targetType: z.enum(["ARTICLE", "BOOK", "CHAPTER", "POST"]),
  targetId: z.string().min(1).max(64),
  parentId: z.string().min(1).max(64).nullish(),
  body: z.string().trim().min(1).max(2000),
});

export const GET = withApi(async (req: NextRequest, { auth }) => {
  const query = parseQuery(req, querySchema);
  const result = await listComments(query, auth?.userId ?? null);
  return paginated(result.items, result.meta);
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, createSchema);
    const comment = await createComment(auth!.userId, {
      targetType: input.targetType,
      targetId: input.targetId,
      body: input.body,
      parentId: input.parentId ?? null,
    });
    return created({ comment });
  },
  {
    auth: true,
    permissions: ["social:interact"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 20, windowSeconds: 60, name: "comments:create" },
  },
);

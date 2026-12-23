import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { toggleMergeRequestCommentReaction } from "@/server/collaboration/merge-request-comment.service";

type Params = { id: string; mrId: string; commentId: string };
const paramsSchema = idParamSchema.extend({
  mrId: z.string().min(1).max(64),
  commentId: z.string().min(1).max(64),
});

export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, mrId, commentId } = parseParams(params, paramsSchema);
    return ok(await toggleMergeRequestCommentReaction(id, auth!.userId, mrId, commentId));
  },
  { auth: true, rateLimit: { limit: 120, windowSeconds: 60, name: "collab:mr-comment-reaction" } },
);

import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { resolveMrCommentSchema } from "@/server/collaboration/collaboration-merge-comment.schemas";
import { resolveMergeRequestThread } from "@/server/collaboration/merge-request-comment.service";

type Params = { id: string; mrId: string; commentId: string };
const paramsSchema = idParamSchema.extend({
  mrId: z.string().min(1).max(64),
  commentId: z.string().min(1).max(64),
});

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, mrId, commentId } = parseParams(params, paramsSchema);
    const { resolved } = await parseBody(req, resolveMrCommentSchema);
    return ok(await resolveMergeRequestThread(id, auth!.userId, mrId, commentId, resolved));
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "collab:mr-comment-resolve" } },
);

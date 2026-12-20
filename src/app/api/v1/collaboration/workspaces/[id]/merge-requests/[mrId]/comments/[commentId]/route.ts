import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { editMrCommentSchema } from "@/server/collaboration/collaboration-merge-comment.schemas";
import {
  deleteMergeRequestComment,
  editMergeRequestComment,
} from "@/server/collaboration/merge-request-comment.service";

type Params = { id: string; mrId: string; commentId: string };
const paramsSchema = idParamSchema.extend({
  mrId: z.string().min(1).max(64),
  commentId: z.string().min(1).max(64),
});

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, mrId, commentId } = parseParams(params, paramsSchema);
    const { body } = await parseBody(req, editMrCommentSchema);
    return ok({ comment: await editMergeRequestComment(id, auth!.userId, mrId, commentId, body) });
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "collab:mr-comment-edit" } },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, mrId, commentId } = parseParams(params, paramsSchema);
    return ok(await deleteMergeRequestComment(id, auth!.userId, mrId, commentId));
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "collab:mr-comment-delete" } },
);

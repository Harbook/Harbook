import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { editCommentSchema } from "@/server/collaboration/collaboration-discussion.schemas";
import {
  deleteDiscussionComment,
  editDiscussionComment,
} from "@/server/collaboration/discussion.service";

type Params = { id: string; commentId: string };
const paramsSchema = idParamSchema.extend({ commentId: z.string().min(1).max(64) });

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, commentId } = parseParams(params, paramsSchema);
    const { body } = await parseBody(req, editCommentSchema);
    return ok({ comment: await editDiscussionComment(id, auth!.userId, commentId, body) });
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "collab:comment-edit" } },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, commentId } = parseParams(params, paramsSchema);
    return ok(await deleteDiscussionComment(id, auth!.userId, commentId));
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "collab:comment-delete" } },
);

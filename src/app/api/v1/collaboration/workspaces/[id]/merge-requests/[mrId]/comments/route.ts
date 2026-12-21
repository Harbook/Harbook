import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, parseQuery, z } from "@/server/core/validation";
import {
  createMrCommentSchema,
  listMrCommentsSchema,
} from "@/server/collaboration/collaboration-merge-comment.schemas";
import {
  createMergeRequestComment,
  listMergeRequestComments,
} from "@/server/collaboration/merge-request-comment.service";

type Params = { id: string; mrId: string };
const paramsSchema = idParamSchema.extend({ mrId: z.string().min(1).max(64) });

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, mrId } = parseParams(params, paramsSchema);
    const query = parseQuery(req, listMrCommentsSchema);
    const result = await listMergeRequestComments(id, auth!.userId, mrId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, mrId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, createMrCommentSchema);
    return created({ comment: await createMergeRequestComment(id, auth!.userId, mrId, input) });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 60, windowSeconds: 60, name: "collab:mr-comment" },
  },
);

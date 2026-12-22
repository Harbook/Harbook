import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { reviewMergeRequestSchema } from "@/server/collaboration/collaboration-merge.schemas";
import { reviewMergeRequest } from "@/server/collaboration/merge-request.service";

type Params = { id: string; mrId: string };
const paramsSchema = idParamSchema.extend({ mrId: z.string().min(1).max(64) });

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, mrId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, reviewMergeRequestSchema);
    return ok({ mergeRequest: await reviewMergeRequest(id, auth!.userId, mrId, input) });
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "collab:mr-review" } },
);

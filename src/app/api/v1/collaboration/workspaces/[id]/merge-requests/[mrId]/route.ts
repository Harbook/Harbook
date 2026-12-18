import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { updateMergeRequestSchema } from "@/server/collaboration/collaboration-merge.schemas";
import {
  getMergeRequest,
  updateMergeRequestStatus,
} from "@/server/collaboration/merge-request.service";

type Params = { id: string; mrId: string };
const paramsSchema = idParamSchema.extend({ mrId: z.string().min(1).max(64) });

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, mrId } = parseParams(params, paramsSchema);
    return ok(await getMergeRequest(id, auth!.userId, mrId));
  },
  { auth: true },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, mrId } = parseParams(params, paramsSchema);
    const { action } = await parseBody(req, updateMergeRequestSchema);
    return ok({ mergeRequest: await updateMergeRequestStatus(id, auth!.userId, mrId, action) });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "collab:mr-status" } },
);
